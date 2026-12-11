/**
 * Room access for the client-first architecture.
 *
 * The client owns the rules: it validates a move locally with the shared
 * engine, then writes the resulting position to Realtime Database. The
 * database rules are the backstop that rejects out-of-turn writes, so a
 * tampered client cannot take a turn that is not its own.
 *
 * Every write goes through `update()` on a multi-path patch so the position,
 * the move history and the metadata change together.
 */

import { ref, set, get, update, remove, onValue, onDisconnect } from 'firebase/database';
import { rtdb } from '../lib/firebase';
import {
  applyMoveToState,
  createInitialGameState,
  gameStateFromFen,
  gridToAlgebraic,
  type GameOutcome,
  type MoveRequest,
  type MoveResult,
} from '../engine';
import { parseSquare } from 'chessops/util';
import {
  createEmptyCardState,
  createEmptyVariantState,
  createPhase1GridConfig,
  type Room,
  type RoomMode,
  type RoomMove,
  type RoomPlayer,
  type RoomTimeControl,
  type TerminationReason,
  type TransformedPiece,
} from '../types/room';
import { getCard, isValidDeck } from '../cards/catalog';
import {
  buildPrepFen,
  isValidArrangement,
  normalizeArrangement,
  type RearrangedRole,
} from '../engine/deployment';
import { VariantEngine } from '../engine/VariantEngine';
import {
  ABYSS_COOLDOWN_TURNS,
  CHARMER_CARD_ID,
  CHARMER_COOLDOWN_TURNS,
  TOWER_CARD_ID,
  TOWER_COOLDOWN_TURNS,
  SPIRIT_CARD_ID,
  cardUnavailableReason,
  REINFORCEMENTS_CARD_ID,
  MAJOR_CONFLICT_CARD_ID,
  MAJOR_CONFLICT_TURNS,
  tickCooldowns,
  toIdArray,
  withTurnConsumed,
  type InGameCardId,
} from './cardLogic';

/** How long the pre-match card selection stage lasts, in milliseconds. */
export const CARD_SELECT_MS = 30_000;

/** Move or clear transformed state alongside a normal chess move.
 *
 * A transformed piece that moves keeps its special state on the new square.
 * A transformed piece that is captured by any mover loses it. The `from` and
 * `to` keys are independent: a mover may capture a transformed piece without
 * the mover itself being transformed.
 */
export function transformedAfterMoveState(
  transformed: Record<string, TransformedPiece>,
  from: string,
  to: string,
  captured: boolean,
): Record<string, TransformedPiece> {
  const next = { ...transformed };
  const moved = next[from];
  delete next[from];
  if (moved) {
    next[to] = moved;
  } else if (captured) {
    delete next[to];
  }
  return next;
}

/** Convert the engine's outcome names to the RTDB room schema. */
function toTerminationReason(outcome: Exclude<GameOutcome, 'ongoing'>): TerminationReason {
  switch (outcome) {
    case 'insufficientMaterial':
      return 'insufficient_material';
    case 'fiftyMoveRule':
      return 'fifty_move_rule';
    case 'threefoldRepetition':
      return 'threefold_repetition';
    default:
      return outcome;
  }
}

/** The identity of a player joining a room. */
export interface RoomPlayerIdentity {
  uid: string;
  displayName: string;
  photoURL: string | null;
  rank: number;
}

/** The clock settings a room is created with. */
export const DEFAULT_TIME_CONTROL: RoomTimeControl = {
  initialMs: 10 * 60 * 1000,
  incrementMs: 0,
};

/** The characters used in a room code. Ambiguous ones are left out. */
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** How long a waiting room survives before it is cleaned up. */
const ROOM_TTL_MS = 10 * 60 * 1000;

/** Generate a six-character room code. */
function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET.charAt(Math.floor(Math.random() * ROOM_CODE_ALPHABET.length));
  }
  return code;
}

/**
 * The room service.
 *
 * Every method is a thin, typed wrapper over the Realtime Database SDK.
 */
class RoomService {
  private roomRef(roomId: string) {
    return ref(rtdb, `rooms/${roomId}`);
  }

  /**
   * Create a waiting room with the creator as the white player.
   *
   * The room code is unique across the database; a collision is retried.
   */
  async createRoom(
    player: RoomPlayerIdentity,
    timeControl: RoomTimeControl = DEFAULT_TIME_CONTROL,
    mode: RoomMode = 'classic',
  ): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const roomId = generateRoomCode();
      const snapshot = await get(this.roomRef(roomId));
      if (snapshot.exists()) continue;

      const now = Date.now();
      const room: Room = {
        metadata: {
          createdAt: now,
          updatedAt: now,
          status: 'waiting',
          mode,
          winner: null,
          terminationReason: null,
          timeControl,
        },
        players: {
          white: {
            uid: player.uid,
            displayName: player.displayName,
            photoURL: player.photoURL,
            rank: player.rank,
            timeRemainingMs: timeControl.initialMs,
          },
          black: null,
        },
        boardState: null,
        cardState: createEmptyCardState(),
        moveHistory: {},
      };

      await set(this.roomRef(roomId), room);
      await this.scheduleRoomExpiry(roomId);
      return roomId;
    }

    throw new Error('Could not allocate a unique room code.');
  }

  /** Delete a waiting room that nobody joined. */
  private async scheduleRoomExpiry(roomId: string): Promise<void> {
    setTimeout(() => {
      void (async () => {
        const snapshot = await get(this.roomRef(roomId));
        const room = snapshot.val() as Room | null;
        if (room?.metadata.status === 'waiting') {
          await remove(this.roomRef(roomId));
        }
      })();
    }, ROOM_TTL_MS);
  }

  /**
   * Join a waiting room as the black player.
   *
   * The database rules only allow writing an empty black slot, so two players
   * cannot claim the same seat.
   */
  async joinRoom(roomId: string, player: RoomPlayerIdentity): Promise<void> {
    const snapshot = await get(this.roomRef(roomId));
    const room = snapshot.val() as Room | null;

    if (!room) {
      throw new Error('This room does not exist.');
    }
    if (room.metadata.status !== 'waiting') {
      throw new Error('This room is no longer accepting players.');
    }
    if (room.players.black) {
      throw new Error('This room is already full.');
    }
    if (room.players.white?.uid === player.uid) {
      throw new Error('You cannot join your own room.');
    }

    const black: RoomPlayer = {
      uid: player.uid,
      displayName: player.displayName,
      photoURL: player.photoURL,
      rank: player.rank,
      timeRemainingMs: room.metadata.timeControl.initialMs,
    };

    // Only claim the empty black seat here. Updating metadata in the same
    // patch would be rejected by the rules: while evaluating
    // `metadata/updatedAt`, the existing room still has no black player, so
    // Firebase cannot identify the joining user as a room member yet.
    await update(this.roomRef(roomId), {
      'players/black': black,
    });
  }

  /** Read a room once. */
  async getRoom(roomId: string): Promise<Room | null> {
    const snapshot = await get(this.roomRef(roomId));
    return (snapshot.val() as Room | null) ?? null;
  }

  /** Subscribe to a room. Returns the unsubscribe function. */
  subscribeToRoom(roomId: string, callback: (room: Room | null) => void): () => void {
    return onValue(this.roomRef(roomId), (snapshot) => {
      callback((snapshot.val() as Room | null) ?? null);
    });
  }

  /**
   * Start the game: both seats are taken and the board is initialised.
   *
   * Only the host may start the game; the rules reject the write otherwise.
   */
  async startGame(roomId: string, hostUid: string): Promise<void> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');
    if (room.players.white?.uid !== hostUid) {
      throw new Error('Only the host can start the game.');
    }
    if (!room.players.black) {
      throw new Error('The room needs two players to start.');
    }

    // Card mode enters the pre-match selection stage instead of the board.
    if (room.metadata.mode === 'card') {
      await this.enterCardSelect(roomId, hostUid);
      return;
    }

    const game = createInitialGameState();
    await update(this.roomRef(roomId), {
      boardState: {
        ...game,
        lastMove: null,
        gridConfig: createPhase1GridConfig(),
        variantState: createEmptyVariantState(),
      },
      'metadata/status': 'in_progress',
      'metadata/updatedAt': Date.now(),
    });
  }

  /**
   * Enter the pre-match card selection stage (card mode only).
   *
   * The host moves the room from `waiting` to `card_select` and stamps the
   * shared start time both clients count their 30 seconds from.
   */
  async enterCardSelect(roomId: string, hostUid: string): Promise<void> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');
    if (room.players.white?.uid !== hostUid) {
      throw new Error('Only the host can start the game.');
    }
    if (!room.players.black) {
      throw new Error('The room needs two players to start.');
    }
    if (room.metadata.mode !== 'card') {
      throw new Error('Card selection is only for card mode rooms.');
    }

    await update(this.roomRef(roomId), {
      'metadata/status': 'card_select',
      'metadata/prepStartMs': Date.now(),
      'metadata/updatedAt': Date.now(),
    });
  }

  /**
   * Store one side's selected cards (and its Redeployment arrangement, when
   * the bronze card is in the deck) and mark them ready, in a single patch.
   *
   * Each player may only touch their own side; the database rules also
   * validate the deck contents. Re-readying after the opponent is already
   * ready is rejected so a player cannot stall the transition.
   */
  async selectCards(
    roomId: string,
    playerUid: string,
    cardIds: string[],
    deployment: readonly RearrangedRole[] | null = null,
  ): Promise<void> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');
    if (room.metadata.status !== 'card_select') {
      throw new Error('The card selection stage has ended.');
    }
    const color = this.getPlayerColor(room, playerUid);
    if (!color) throw new Error('You are not a player in this room.');
    if (!isValidDeck(cardIds)) {
      throw new Error('That card deck is not valid.');
    }

    // The arrangement only matters when the Redeployment card is chosen.
    const hasRedeployment = cardIds.some(
      (id) => getCard(id)?.prepEffect === 'redeployment',
    );
    // The arrangement only matters when the Redeployment card is chosen; a
    // null clears any stale value left from an earlier selection.
    let deploymentPayload: readonly RearrangedRole[] | null = null;
    if (hasRedeployment) {
      if (deployment === null || !isValidArrangement(deployment)) {
        throw new Error('The back-rank arrangement is not valid.');
      }
      deploymentPayload = deployment;
    }
    await update(this.roomRef(roomId), {
      [`cardState/${color}/deck`]: cardIds,
      [`cardState/${color}/deployment`]: deploymentPayload ? [...deploymentPayload] : null,
      [`cardState/${color}/ready`]: true,
    });
  }

  /**
   * Move the room into the game once both sides are ready, or when the
   * selection timer has run out.
   *
   * Only the host runs this: writing the board state is host-only (the rules
   * let the white player create the position), so the host is the one that
   * observes the "both ready or deadline" condition and writes the transition.
   * The guest simply waits for `in_progress`.
   */
  async commitCardSelect(roomId: string): Promise<void> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');
    if (room.metadata.status !== 'card_select') {
      throw new Error('The card selection stage has ended.');
    }

    const white = room.cardState.white;
    const black = room.cardState.black;
    const whiteReady = white?.ready ?? false;
    const blackReady = black?.ready ?? false;
    const bothReady = whiteReady && blackReady;
    const deadline = room.metadata.prepStartMs ?? 0;
    const expired = deadline > 0 && Date.now() - deadline >= CARD_SELECT_MS;
    if (!bothReady && !expired) {
      throw new Error('Both players must be ready before the game starts.');
    }

    // Redeployment is a prep effect: a side that chose the card reorders its
    // back rank, so the starting position is built from both sides' choices
    // instead of the standard setup. RTDB drops empty arrays on write, so a
    // side that never picked a card reads back no `deck` at all.
    const whiteDeck = white?.deck ?? [];
    const blackDeck = black?.deck ?? [];
    const whiteHasRedep = whiteDeck.some(
      (id) => getCard(id)?.prepEffect === 'redeployment',
    );
    const blackHasRedep = blackDeck.some(
      (id) => getCard(id)?.prepEffect === 'redeployment',
    );
    const whiteDeployment = whiteHasRedep ? normalizeArrangement(white?.deployment) : null;
    const blackDeployment = blackHasRedep ? normalizeArrangement(black?.deployment) : null;
    const startingFen = buildPrepFen(
      whiteHasRedep ? whiteDeployment : null,
      blackHasRedep ? blackDeployment : null,
    );
    // Derive the game state from the (possibly reordered) starting position.
    const game =
      startingFen === createInitialGameState().fen
        ? createInitialGameState()
        : gameStateFromFen(startingFen);

    const patch: Record<string, unknown> = {
      boardState: {
        ...game,
        lastMove: null,
        gridConfig: createPhase1GridConfig(),
        variantState: createEmptyVariantState(),
      },
      'metadata/status': 'in_progress',
      'metadata/updatedAt': Date.now(),
    };

    // Note: when the deadline expired before both sides pressed ready, we
    // still transition — the game proceeds with each side's selected deck
    // (an empty deck is legal). The `ready` flags are a pre-match concern;
    // they are not written here because each side's `cardState` is only
    // writable by that side's owner, and the host cannot set the guest's flag.

    try {
      await update(this.roomRef(roomId), patch);
    } catch {
      // The board state write is host-only; if the caller is the guest and
      // the race lost, the host (or the other client's retry) has already
      // committed. Check the room instead of failing.
      const now = await this.getRoom(roomId);
      if (now?.metadata.status !== 'in_progress') {
        throw new Error('Could not start the game.');
      }
    }
  }

  /**
   * Play a move.
   *
   * The move is validated against the rules by the shared engine before
   * anything is written. The write itself is a single atomic patch covering
   * the new position and the appended history entry, and the database rules
   * additionally require that the writer owns the side to move.
   */
  async playMove(
    roomId: string,
    playerUid: string,
    request: MoveRequest,
    clockMs?: number,
  ): Promise<RoomMove> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');
    if (!room.boardState) throw new Error('The game has not started yet.');
    if (room.metadata.status !== 'in_progress') {
      throw new Error('This game is already over.');
    }

    const color = this.getPlayerColor(room, playerUid);
    if (!color) throw new Error('You are not a player in this room.');
    if (room.boardState.turn !== color) {
      throw new Error('It is not your turn.');
    }

    const effects = {
      holes: toIdArray(room.boardState.gridConfig?.holes),
      transformed: room.boardState.variantState?.transformed ?? {},
      barrier: room.boardState.variantState?.barrier ?? null,
    };
    const hasVariant = effects.holes.length > 0 || Object.keys(effects.transformed).length > 0 || Boolean(effects.barrier);
    const applied = hasVariant
      ? (() => {
          const engine = new VariantEngine(room.boardState.fen, effects);
          const fromSquare = parseSquare(request.from);
          const toSquare = parseSquare(request.to);
          if (fromSquare === undefined || toSquare === undefined) return { ok: false as const, reason: 'Invalid move square.' };
          const positionPiece = engine.getPosition().board.get(fromSquare);
          if (!positionPiece || positionPiece.color !== color) return { ok: false as const, reason: 'It is not your piece.' };
          const captured = engine.getPosition().board.get(toSquare);
          const result = engine.applyNormalMove(request.from, request.to);
          if (!result.ok || !result.fen) return { ok: false as const, reason: result.ok ? 'Move produced no position.' : result.reason };
          const next = gameStateFromFen(result.fen);
          const moveResult: MoveResult = {
            san: `${request.from}-${request.to}`,
            isValid: true,
            capturedPiece: captured ? `${captured.color === 'white' ? 'w' : 'b'}${captured.role}` : undefined,
            newFen: result.fen,
            isCheck: false,
            isCheckmate: result.isKingCapture === true,
            isStalemate: false,
            isInsufficientMaterial: false,
            isFiftyMoveRule: false,
            isThreefoldRepetition: false,
            nextTurn: room.boardState.turn === 'white' ? 'black' : 'white',
          };
          // Include the transformed state from the engine result (handles Spirit capture correctly)
          return { ok: true as const, state: next, result: moveResult, isKingCapture: result.isKingCapture, capturedKingColor: result.capturedKingColor, transformed: result.effects?.transformed };
        })()
      : applyMoveToState(room.boardState, request, playerUid, Date.now());
    if (!applied.ok) {
      throw new Error(applied.reason);
    }

    // Check variant game over: a side with no king pieces loses, OR Spirit captured a King.
    let variantGameOver: { isOver: boolean; winner?: 'white' | 'black' | 'draw' } = { isOver: false };
    const isSpiritKingCapture = hasVariant && ('isKingCapture' in applied) && applied.isKingCapture;
    if (hasVariant) {
      const variantEngine = new VariantEngine(applied.state.fen, {
        holes: toIdArray(room.boardState.gridConfig?.holes),
        transformed: room.boardState.variantState?.transformed ?? {},
        barrier: room.boardState.variantState?.barrier ?? null,
      });
      variantGameOver = variantEngine.isVariantGameOver();
    }
    // Spirit King capture = immediate game over
    if (isSpiritKingCapture && 'capturedKingColor' in applied && applied.capturedKingColor) {
      variantGameOver = { isOver: true, winner: applied.capturedKingColor === 'white' ? 'black' : 'white' };
    }

    // Realtime Database strips empty objects: a freshly created room has no
    // `moveHistory` key until the first move is written, so it is read with
    // a fallback.
    const moveNumber = Object.keys(room.moveHistory ?? {}).length;
    const move: RoomMove = {
      from: request.from,
      to: request.to,
      san: applied.result.san,
      type: applied.result.capturedPiece ? 'capture' : 'move',
      by: playerUid,
      timestamp: Date.now(),
      // Realtime Database rejects `undefined` anywhere in the payload, so
      // the promotion piece is only present when the move actually has one.
      ...(request.promotion ? { promotion: request.promotion } : {}),
    };

    const activeBarrier = room.boardState.variantState?.barrier;
    let barrierAfterMove = activeBarrier;
    // Use transformed from engine result (handles Spirit capture correctly),
    // otherwise compute normally.
    const transformedAfterMove = 'transformed' in applied && applied.transformed
      ? applied.transformed
      : transformedAfterMoveState(
          room.boardState.variantState?.transformed ?? {},
          request.from,
          request.to,
          Boolean(applied.result.capturedPiece),
        );
    if (activeBarrier) {
      const candidate = activeBarrier.owner === color
        ? { ...activeBarrier, turnsLeft: activeBarrier.turnsLeft - 1 }
        : activeBarrier;
      const barrierEngine = new VariantEngine(applied.state.fen, {
        holes: toIdArray(room.boardState.gridConfig?.holes),
        transformed: room.boardState.variantState?.transformed ?? {},
        barrier: candidate,
      });
      barrierAfterMove = barrierEngine.barrierDissolved() ? null : candidate;
    }

    const isGameOver = variantGameOver.isOver || applied.state.outcome !== 'ongoing';
    const winner = variantGameOver.winner ?? (applied.state.outcome === 'checkmate' ? color : 'draw');
    const terminationReason = variantGameOver.isOver
      ? variantGameOver.winner === 'draw' ? 'insufficient_material' : 'checkmate'
      : applied.state.outcome !== 'ongoing'
        ? toTerminationReason(applied.state.outcome as Exclude<GameOutcome, 'ongoing'>)
        : 'checkmate';

    const patch: Record<string, unknown> = {
      boardState: {
        ...applied.state,
        lastMove: move,
        isGameOver,
        outcome: isGameOver ? (variantGameOver.winner === 'draw' ? 'stalemate' : 'checkmate') : 'ongoing',
        // RTDB omits empty arrays/objects when reading. Reconstruct the
        // Phase 1 containers instead of echoing possibly-undefined fields
        // from the read-back room.
        gridConfig: {
          minRow: room.boardState.gridConfig?.minRow ?? createPhase1GridConfig().minRow,
          maxRow: room.boardState.gridConfig?.maxRow ?? createPhase1GridConfig().maxRow,
          minCol: room.boardState.gridConfig?.minCol ?? createPhase1GridConfig().minCol,
          maxCol: room.boardState.gridConfig?.maxCol ?? createPhase1GridConfig().maxCol,
          holes: room.boardState.gridConfig?.holes ?? [],
        },
        variantState: {
          royalTag: {
            white: room.boardState.variantState?.royalTag?.white ?? null,
            black: room.boardState.variantState?.royalTag?.black ?? null,
          },
          hiddenPieces: room.boardState.variantState?.hiddenPieces ?? {},
          activeBarriers: room.boardState.variantState?.activeBarriers ?? [],
          transformed: transformedAfterMove,
          barrier: barrierAfterMove ?? null,
        },
      },
      [`moveHistory/${moveNumber}`]: move,
      'metadata/updatedAt': Date.now(),
      ...(isGameOver
        ? {
            'metadata/status': 'completed',
            'metadata/winner': winner,
            'metadata/terminationReason': terminationReason,
          }
        : {}),
    };

    // The clock is written in the same patch, so the time the player had left
    // when they moved and the increment land together.
    if (clockMs !== undefined) {
      const increment = room.metadata.timeControl.incrementMs ?? 0;
      const next = Math.max(0, Math.round(clockMs)) + increment;
      patch[`players/${color}/timeRemainingMs`] = next;
    }

    // A normal move consumes one of the player's turns, so tick each of their
    // in-deck card cooldowns in the same atomic patch. Card actions are free
    // and do not tick this counter. (The Major Conflict lifetime is consumed
    // in the boardState patch above, only on the owner's normal turns.)
    const cooldownsAfterMove = tickCooldowns(room.cardState?.[color]);
    for (const [cardId, remaining] of Object.entries(cooldownsAfterMove)) {
      patch[`cardState/${color}/cooldowns/${cardId}`] = remaining;
    }

    await update(this.roomRef(roomId), patch);

    return move;
  }

  /**
   * Use an in-game card during the owner's turn.
   *
   * The Abyss is a free action: it creates three holes and starts a 15-turn
   * cooldown, leaving the turn and clock untouched. Small Reinforcements is
   * a one-shot that *consumes* the turn — it summons a knight or bishop onto
   * an empty home-half square, flips the turn, writes the clock, and records
   * the card as used. The role and the remaining clock are only relevant to
   * the latter; they are omitted for The Abyss.
   */
  async useCard(
    roomId: string,
    playerUid: string,
    cardId: InGameCardId,
    targets: [number, number][],
    role?: 'knight' | 'bishop',
    clockMs?: number,
    specialAction: 'transform' | 'skill' = 'skill',
    victimSquare?: string,
  ): Promise<RoomMove> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');
    if (!room.boardState) throw new Error('The game has not started yet.');
    const color = this.getPlayerColor(room, playerUid);
    if (!color) throw new Error('You are not a player in this room.');
    const reason = cardUnavailableReason(room, color, cardId, specialAction);
    if (reason) throw new Error(reason);

    const effects = {
      holes: toIdArray(room.boardState.gridConfig?.holes),
      transformed: room.boardState.variantState?.transformed ?? {},
      barrier: room.boardState.variantState?.barrier ?? null,
    };
    const engine = new VariantEngine(room.boardState.fen, effects);
    const timestamp = Date.now();
    const moveNumber = Object.keys(room.moveHistory ?? {}).length;

    if (cardId === TOWER_CARD_ID || cardId === CHARMER_CARD_ID || cardId === SPIRIT_CARD_ID) {
      if (targets.length !== 1) throw new Error('Choose the special piece square.');
      const square = gridToAlgebraic(targets[0][0], targets[0][1]);
      const transformed = room.boardState.variantState?.transformed ?? {};
      const ownSpecial = Object.entries(transformed).find(
        ([key, piece]) => key === square && piece.cardId === cardId && piece.color === color,
      );

      if (specialAction === 'transform') {
        if (ownSpecial) throw new Error('That card already has a transformed piece.');
        const result = engine.applyTransformation(color, cardId, square);
        if (!result.ok) throw new Error(result.reason);
        const move: RoomMove = {
          from: square, to: square, san: `${cardId} transformation`, type: 'card', cardId, by: playerUid, timestamp,
        };
        const nextFen = withTurnConsumed(room.boardState.fen, color);
        const next = gameStateFromFen(nextFen);
        // Check variant game over: a side with no king pieces loses.
        const variantEngine = new VariantEngine(next.fen, {
          holes: toIdArray(room.boardState.gridConfig?.holes),
          transformed: result.effects.transformed,
          barrier: room.boardState.variantState?.barrier ?? null,
        });
        const variantGameOver = variantEngine.isVariantGameOver();
        const isGameOver = variantGameOver.isOver || next.outcome !== 'ongoing';
        const winner = variantGameOver.winner ?? (next.outcome === 'checkmate' ? color : 'draw');
        const terminationReason = variantGameOver.isOver
          ? variantGameOver.winner === 'draw' ? 'insufficient_material' : 'checkmate'
          : next.outcome !== 'ongoing'
            ? toTerminationReason(next.outcome as Exclude<GameOutcome, 'ongoing'>)
            : 'checkmate';
        const patch: Record<string, unknown> = {
          boardState: {
            ...next,
            lastMove: move,
            gridConfig: { ...createPhase1GridConfig(), holes: toIdArray(room.boardState.gridConfig?.holes) },
            variantState: { ...(room.boardState.variantState ?? createEmptyVariantState()), transformed: result.effects.transformed },
            isGameOver,
            outcome: isGameOver ? (variantGameOver.winner === 'draw' ? 'stalemate' : 'checkmate') : 'ongoing',
          },
          [`cardState/${color}/used`]: Array.from(new Set([...toIdArray(room.cardState?.[color]?.used), cardId])),
          [`moveHistory/${moveNumber}`]: move,
          'metadata/updatedAt': timestamp,
        };
        if (clockMs !== undefined) patch[`players/${color}/timeRemainingMs`] = Math.max(0, Math.round(clockMs)) + (room.metadata.timeControl.incrementMs ?? 0);
        if (isGameOver) {
          patch['metadata/status'] = 'completed';
          patch['metadata/winner'] = winner;
          patch['metadata/terminationReason'] = terminationReason;
        }
        await update(this.roomRef(roomId), patch);
        return move;
      }

      const special = Object.entries(transformed).find(([, piece]) => piece.cardId === cardId && piece.color === color);
      if (!special) throw new Error(`Use ${cardId} transformation before its skill.`);

      if (cardId === CHARMER_CARD_ID && !victimSquare) {
        throw new Error('Choose a skill target.');
      }
      const target = gridToAlgebraic(targets[0][0], targets[0][1]);
      const result = cardId === TOWER_CARD_ID
        ? engine.applyTowerSkill(color, special[0], target)
        : engine.applyCharmerSkill(color, special[0], victimSquare!, target);
      if (!result.ok || !result.fen) throw new Error(result.ok ? 'Skill produced no position.' : result.reason);
      const next = gameStateFromFen(withTurnConsumed(result.fen, color));
      // Check variant game over: a side with no king pieces loses.
      const variantEngine = new VariantEngine(next.fen, {
        holes: toIdArray(room.boardState.gridConfig?.holes),
        transformed: result.effects.transformed,
        barrier: room.boardState.variantState?.barrier ?? null,
      });
      const variantGameOver = variantEngine.isVariantGameOver();
      const isGameOver = variantGameOver.isOver || next.outcome !== 'ongoing';
      const winner = variantGameOver.winner ?? (next.outcome === 'checkmate' ? color : 'draw');
      const terminationReason = variantGameOver.isOver
        ? variantGameOver.winner === 'draw' ? 'insufficient_material' : 'checkmate'
        : toTerminationReason(next.outcome as Exclude<GameOutcome, 'ongoing'>);
      const cooldown = cardId === TOWER_CARD_ID ? TOWER_COOLDOWN_TURNS : CHARMER_COOLDOWN_TURNS;
      const move: RoomMove = { from: special[0], to: target, san: `${cardId} skill`, type: 'card', cardId, by: playerUid, timestamp };
      const patch: Record<string, unknown> = {
        boardState: { ...next, lastMove: move, gridConfig: { ...createPhase1GridConfig(), holes: toIdArray(room.boardState.gridConfig?.holes) }, variantState: { ...(room.boardState.variantState ?? createEmptyVariantState()), transformed: result.effects.transformed }, isGameOver, outcome: isGameOver ? (variantGameOver.winner === 'draw' ? 'stalemate' : 'checkmate') : 'ongoing' },
        [`cardState/${color}/cooldowns/${cardId}`]: cooldown,
        [`moveHistory/${moveNumber}`]: move,
        'metadata/updatedAt': timestamp,
      };
      if (clockMs !== undefined) patch[`players/${color}/timeRemainingMs`] = Math.max(0, Math.round(clockMs)) + (room.metadata.timeControl.incrementMs ?? 0);
      if (isGameOver) {
        patch['metadata/status'] = 'completed';
        patch['metadata/winner'] = winner;
        patch['metadata/terminationReason'] = terminationReason;
      }
      await update(this.roomRef(roomId), patch);
      return move;
    }

    if (cardId === MAJOR_CONFLICT_CARD_ID) {
      if (targets.length !== 1) throw new Error('Choose a corner for the 6x6 box.');
      const result = engine.applyMajorConflict(targets[0], color, MAJOR_CONFLICT_TURNS);
      if (!result.ok) throw new Error(result.reason);
      const move: RoomMove = {
        from: '', to: gridToAlgebraic(targets[0][0], targets[0][1]),
        san: 'Major Conflict', type: 'card', cardId, by: playerUid, timestamp,
      };
      const used = toIdArray(room.cardState?.[color]?.used);
      if (!used.includes(cardId)) used.push(cardId);
      const patch: Record<string, unknown> = {
        'boardState/variantState/barrier': result.effects.barrier,
        'boardState/lastMove': move,
        [`cardState/${color}/used`]: used,
        [`moveHistory/${moveNumber}`]: move,
        'metadata/updatedAt': timestamp,
      };
      await update(this.roomRef(roomId), patch);
      return move;
    }

    if (cardId === REINFORCEMENTS_CARD_ID) {
      if (!role) throw new Error('Choose which piece to summon.');
      const result = engine.applyReinforcement(color, targets[0], role);
      if (!result.ok) throw new Error(result.reason);
      if (!result.fen) throw new Error('Reinforcements produced no position.');

      // The card consumes the turn: flip the FEN to the opponent's side,
      // advance the move counters, and derive the fresh board state from it.
      const nextFen = withTurnConsumed(result.fen, color);
      const next = gameStateFromFen(nextFen);

      // Check variant game over: a side with no king pieces loses.
      const variantEngine = new VariantEngine(next.fen, {
        holes: toIdArray(room.boardState.gridConfig?.holes),
        transformed: room.boardState.variantState?.transformed ?? {},
        barrier: room.boardState.variantState?.barrier ?? null,
      });
      const variantGameOver = variantEngine.isVariantGameOver();
      const isGameOver = variantGameOver.isOver || next.isGameOver;
      const winner = variantGameOver.winner ?? (next.outcome === 'checkmate' ? color : 'draw');
      const terminationReason = variantGameOver.isOver
        ? variantGameOver.winner === 'draw' ? 'insufficient_material' : 'checkmate'
        : next.outcome !== 'ongoing'
          ? toTerminationReason(next.outcome as Exclude<GameOutcome, 'ongoing'>)
          : 'checkmate';

      const targetAlgebraic = gridToAlgebraic(targets[0][0], targets[0][1]);
      const move: RoomMove = {
        from: '',
        to: targetAlgebraic,
        san: `Small Reinforcements (${role})`,
        type: 'card',
        cardId,
        by: playerUid,
        timestamp,
      };

      const used = toIdArray(room.cardState?.[color]?.used);
      if (!used.includes(cardId)) used.push(cardId);

      // Written as one boardState node, exactly like playMove, so the
      // database rule evaluates the merged node the same way.
      const patch: Record<string, unknown> = {
        boardState: {
          fen: next.fen,
          turn: next.turn,
          fullMoveNumber: next.fullMoveNumber,
          halfMoveClock: next.halfMoveClock,
          lastMove: move,
          isCheck: next.isCheck,
          isGameOver,
          outcome: isGameOver ? (variantGameOver.winner === 'draw' ? 'stalemate' : 'checkmate') : 'ongoing',
          gridConfig: {
            minRow: room.boardState.gridConfig?.minRow ?? createPhase1GridConfig().minRow,
            maxRow: room.boardState.gridConfig?.maxRow ?? createPhase1GridConfig().maxRow,
            minCol: room.boardState.gridConfig?.minCol ?? createPhase1GridConfig().minCol,
            maxCol: room.boardState.gridConfig?.maxCol ?? createPhase1GridConfig().maxCol,
            holes: toIdArray(room.boardState.gridConfig?.holes),
          },
          variantState: room.boardState.variantState ?? createEmptyVariantState(),
        },
        [`cardState/${color}/used`]: used,
        [`moveHistory/${moveNumber}`]: move,
        'metadata/updatedAt': timestamp,
      };

      // A consumed turn spends the clock, exactly like a normal move.
      if (clockMs !== undefined) {
        const increment = room.metadata.timeControl.incrementMs ?? 0;
        patch[`players/${color}/timeRemainingMs`] =
          Math.max(0, Math.round(clockMs)) + increment;
      }

      if (isGameOver) {
        patch['metadata/status'] = 'completed';
        patch['metadata/winner'] = winner;
        patch['metadata/terminationReason'] = terminationReason;
      }

      await update(this.roomRef(roomId), patch);
      return move;
    }

    const result = engine.applyAbyss(targets);
    if (!result.ok) throw new Error(result.reason);

    const move: RoomMove = {
      from: '',
      to: '',
      san: 'The Abyss',
      type: 'card',
      cardId,
      by: playerUid,
      timestamp,
    };
    const existingCooldowns = room.cardState?.[color]?.cooldowns ?? {};
    const cooldowns = {
      ...existingCooldowns,
      [cardId]: ABYSS_COOLDOWN_TURNS,
    };

    // This is intentionally a free action: leave the turn, FEN and clocks
    // intact while atomically updating the holes, card cooldown, and history.
    const patch: Record<string, unknown> = {
      'boardState/gridConfig': {
        minRow: room.boardState.gridConfig?.minRow ?? createPhase1GridConfig().minRow,
        maxRow: room.boardState.gridConfig?.maxRow ?? createPhase1GridConfig().maxRow,
        minCol: room.boardState.gridConfig?.minCol ?? createPhase1GridConfig().minCol,
        maxCol: room.boardState.gridConfig?.maxCol ?? createPhase1GridConfig().maxCol,
        holes: result.effects.holes,
      },
      'boardState/lastMove': move,
      [`cardState/${color}/cooldowns`]: cooldowns,
      [`moveHistory/${moveNumber}`]: move,
      'metadata/updatedAt': timestamp,
    };

    await update(this.roomRef(roomId), patch);
    return move;
  }

  /**
   * Concede the game. The opponent wins.
   */
  async resign(roomId: string, playerUid: string): Promise<void> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');

    const color = this.getPlayerColor(room, playerUid);
    if (!color) throw new Error('You are not a player in this room.');

    const winner = color === 'white' ? 'black' : 'white';
    await this.finish(roomId, winner, 'resignation');
  }

  /** Offer a draw to the opponent. */
  async offerDraw(roomId: string, playerUid: string): Promise<void> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');
    if (!this.getPlayerColor(room, playerUid)) {
      throw new Error('You are not a player in this room.');
    }

    await update(this.roomRef(roomId), {
      'metadata/drawOfferedBy': playerUid,
      'metadata/updatedAt': Date.now(),
    });
  }

  /** Accept a draw offer and end the game. */
  async acceptDraw(roomId: string, playerUid: string): Promise<void> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');
    if (!this.getPlayerColor(room, playerUid)) {
      throw new Error('You are not a player in this room.');
    }

    await this.finish(roomId, 'draw', 'draw_agreement');
  }

  /**
   * End the game with the given outcome.
   *
   * The UI reads the result from `metadata.status`, so no board state write
   * is needed here. The board rules would reject it anyway: they require
   * the turn to flip, and finishing the game leaves the turn unchanged.
   */
  private async finish(
    roomId: string,
    winner: 'white' | 'black' | 'draw',
    reason: TerminationReason,
  ): Promise<void> {
    await update(this.roomRef(roomId), {
      'metadata/status': 'completed',
      'metadata/winner': winner,
      'metadata/terminationReason': reason,
      'metadata/updatedAt': Date.now(),
    });
  }

  /**
   * End the game because a player ran out of time.
   */
  async flagTimeout(roomId: string, loserUid: string): Promise<void> {
    const room = await this.getRoom(roomId);
    if (!room) throw new Error('This room does not exist.');

    const color = this.getPlayerColor(room, loserUid);
    if (!color) throw new Error('You are not a player in this room.');

    const winner = color === 'white' ? 'black' : 'white';
    await this.finish(roomId, winner, 'timeout');
  }

  /**
   * Store a player's remaining time.
   *
   * The rules only let a player write their own clock, so neither side can
   * freeze the other's time.
   */
  async updateClock(roomId: string, color: 'white' | 'black', timeRemainingMs: number): Promise<void> {
    await update(this.roomRef(roomId), {
      [`players/${color}/timeRemainingMs`]: Math.max(0, Math.round(timeRemainingMs)),
    });
  }

  /** Remove a room entirely. */
  async deleteRoom(roomId: string): Promise<void> {
    await remove(this.roomRef(roomId));
  }

  /**
   * Record the player's presence and clean it up when they disconnect.
   */
  async setPresence(uid: string, activeRoom: string | null): Promise<void> {
    const presenceRef = ref(rtdb, `presence/${uid}`);
    await set(presenceRef, { status: 'online', activeRoom, lastSeen: Date.now() });
    await onDisconnect(presenceRef).set({ status: 'offline', activeRoom: null, lastSeen: Date.now() });
  }

  /** Clear the player's presence record. */
  async clearPresence(uid: string): Promise<void> {
    await remove(ref(rtdb, `presence/${uid}`));
  }

  /** Subscribe to the number of authenticated clients currently online. */
  subscribeToOnlineCount(onCount: (count: number) => void, onError?: (error: Error) => void): () => void {
    return onValue(
      ref(rtdb, 'presence'),
      (snapshot) => {
        const presence = snapshot.val() as Record<string, { status?: string }> | null;
        const onlineCount = presence
          ? Object.values(presence).filter((record) => record?.status === 'online').length
          : 0;
        onCount(onlineCount);
      },
      (error) => {
        console.error('Failed to subscribe to online presence:', error);
        onError?.(error);
      },
    );
  }

  /** The colour a player sits on, or null when they are not in the room. */
  getPlayerColor(room: Room, uid: string): 'white' | 'black' | null {
    if (room.players.white?.uid === uid) return 'white';
    if (room.players.black?.uid === uid) return 'black';
    return null;
  }

  /** Rebuild the game state of a room from its stored position. */
  toGameState(room: Room) {
    if (!room.boardState) return null;
    return gameStateFromFen(room.boardState.fen);
  }
}

export const roomService = new RoomService();
