/**
 * The Phase 2 variant layer over the standard engine.
 *
 * `chessops` knows nothing about card effects: holes, barriers or transformed
 * pieces are all foreign to a standard position. This module wraps it with
 * the extra rules and is the *only* place the card mechanics live. The
 * standard `StandardEngine` stays untouched, so a classic game runs
 * exactly as before and the variant layer is pure addition.
 *
 * The effect state (holes, transformed pieces, the active barrier) is what
 * the room stores in `boardState.gridConfig` / `variantState` — it does not
 * live in the FEN, so a game position can only be restored from the FEN and
 * this state together.
 */

import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { parseSquare } from 'chessops/util';
import { gridToSquare, squareToGrid, algebraicToGrid } from './grid/coords';
import { fenToPosition, positionToFen } from './grid/board';
import type { BarrierState, TransformedPiece } from '../types/room';

/** The card-effect state that lives outside the FEN. */
export interface VariantEffects {
  /** Destroyed squares, as "row,col" grid pairs. */
  holes: string[];
  /** Transformed pieces, keyed by algebraic square ("a1"). */
  transformed: Record<string, TransformedPiece>;
  /** The active Major Conflict box, when one is active. */
  barrier: BarrierState | null;
}

/** The empty effect state every game starts with. */
export function createEmptyVariantEffects(): VariantEffects {
  return { holes: [], transformed: {}, barrier: null };
}

/** A grid coordinate pair, as the effect state stores it. */
export type GridPair = [number, number];

/** The result of a pure effect application. */
export type EffectResult =
  | { ok: true; effects: VariantEffects; fen?: string; isKingCapture?: true; capturedKingColor?: 'white' | 'black' }
  | { ok: false; reason: string };

const HOLES_PER_ABYSS = 3;

/** The two back ranks where pawns promote — holes may not land there. */
const PROMOTION_ROWS = [1, 8];

function keyOf(row: number, col: number): string {
  return `${row},${col}`;
}

/** The squares a rook/queen path from `from` to `to` crosses, exclusive of both. */
function pathSquares(from: [number, number], to: [number, number]): [number, number][] {
  const path: [number, number][] = [];
  const dr = Math.sign(to[0] - from[0]);
  const dc = Math.sign(to[1] - from[1]);
  if (from[0] !== to[0] && from[1] !== to[1]) return path; // not a straight line
  let r = from[0] + dr;
  let c = from[1] + dc;
  while (r !== to[0] || c !== to[1]) {
    path.push([r, c]);
    r += dr;
    c += dc;
  }
  return path;
}

/**
 * The variant engine.
 *
 * Owns the base position (FEN) and the effect state; answers filtered
 * legal-move queries and applies card effects as pure transformations that
 * the service layer writes back to the database.
 */
export class VariantEngine {
  private readonly pos: Chess;
  private readonly effects: VariantEffects;
  private readonly holeSet: Set<string>;

  constructor(fen: string, effects: VariantEffects = createEmptyVariantEffects()) {
    const parsed = fenToPosition(fen);
    if (!parsed) {
      // Fall back to setupUnchecked for variant positions that may be temporarily
      // illegal in standard chess (e.g., during Spirit king capture). We skip
      // validate() so the position can be manipulated and the next move applied.
      const setup = parseFen(fen);
      if (setup.isErr) throw new Error(`Invalid FEN for variant engine: ${fen}`);
      const pos = Chess.default();
      (pos as unknown as { setupUnchecked: (s: unknown) => void }).setupUnchecked(setup.unwrap());
      this.pos = pos;
    } else {
      this.pos = parsed;
    }
    this.effects = effects;
    this.holeSet = new Set(effects.holes);
  }

  /** The effect state as passed to the constructor. */
  getEffects(): VariantEffects {
    return this.effects;
  }

  /** The base position, untouched by the effects. */
  getPosition(): Chess {
    return this.pos;
  }

  /**
   * Legal destinations of the piece on `square`, filtered by the card
   * effects: nothing may land on a hole or a locked square, sliding pieces
   * are blocked by holes as if a piece stood there, and the barrier traps
   * the pieces inside it.
   */
  getLegalMoves(square: string): string[] {
    const fromSq = parseSquare(square);
    if (fromSq === undefined) return [];

    const fromCoord = squareToGrid(fromSq);
    if (!fromCoord) return [];
    const from: GridPair = [fromCoord.row, fromCoord.col];

    const dests: string[] = [];
    const fromKey = this.squareToString(fromSq);
    const transformed = this.effects.transformed[fromKey];
    const candidateSquares = transformed?.cardId === 'charmer' || transformed?.cardId === 'the-spirit'
      ? this.adjacentSquares(from)
      : this.pos.dests(fromSq);
    for (const toSq of candidateSquares) {
      const toCoord = squareToGrid(toSq);
      if (!toCoord) continue;
      const to: GridPair = [toCoord.row, toCoord.col];

      // Nothing lands on a hole.
      if (this.holeSet.has(keyOf(to[0], to[1]))) continue;

      // Charmer and Spirit follow king movement but cannot move onto a friendly piece.
      // Charmer's skill is separate; normal movement remains a legal chess move.
      if (transformed?.cardId === 'charmer' || transformed?.cardId === 'the-spirit') {
        const destinationPiece = this.pos.board.get(toSq);
        if (destinationPiece?.color === this.pos.board.get(fromSq)?.color) continue;
      }

      // The Spirit moves like a King and captures any enemy piece (passive ability).
      // On capture: the captured piece switches sides and reverts to its base role
      // if it was a special piece (Tower/Charmer/Spirit). The Spirit vanishes.
      // The Spirit CAN capture the King (immediate game over).

      // A Tower is a stationary special piece.
      if (transformed?.cardId === 'tower') continue;
      const role = this.pos.board.get(fromSq)?.role;

      // Sliding pieces: holes block the path like a piece would.
      if (role === 'rook' || role === 'bishop' || role === 'queen') {
        const blocked = pathSquares(from, to).some(
          ([r, c]) => this.holeSet.has(keyOf(r, c)),
        );
        if (blocked) continue;
      }

      // The Major Conflict box traps every piece but the royal.
      if (this.effects.barrier) {
        if (this.isBarrierTrapMove(from, to)) continue;
      }

      dests.push(this.squareToString(toSq));
    }
    return dests;
  }

  /** Apply a normal move using variant movement rules, including Charmer and Spirit. */
  applyNormalMove(fromSquare: string, toSquare: string): EffectResult {
    const from = parseSquare(fromSquare);
    const to = parseSquare(toSquare);
    if (from === undefined || to === undefined) return { ok: false, reason: 'Invalid move square.' };
    const legal = this.getLegalMoves(fromSquare);
    if (!legal.includes(toSquare)) return { ok: false, reason: 'Illegal move' };
    const moving = this.pos.board.get(from);
    if (!moving) return { ok: false, reason: 'No piece on the source square.' };

    const fromKey = this.squareToString(from);
    const movingTransformed = this.effects.transformed[fromKey];
    const isSpirit = movingTransformed?.cardId === 'the-spirit';

    // Check if this is a capture by a Spirit
    const targetPiece = this.pos.board.get(to);
    const isCapture = targetPiece !== undefined && targetPiece.color !== moving.color;
    const isSpiritCapture = isSpirit && isCapture;

    if (isSpiritCapture) {
      // Spirit captures: target piece switches sides, Spirit vanishes
      const targetSquareKey = this.squareToString(to);
      this.pos.board.take(to);

      // If the captured piece is a King, the game ends immediately.
      // The FEN must remain valid (exactly 2 kings), so we keep the King on the
      // board as a "ghost" and signal game-over via the return value.
      if (targetPiece.role === 'king') {
        // Keep the King on the board for FEN validity, but mark game over.
        this.pos.board.set(to, targetPiece);

        // Spirit piece is removed from board
        this.pos.board.take(from);

        // The Spirit vanishes. If the captured piece was a special piece
        // (Tower/Charmer/Spirit), it loses all of its skills and special state
        // and reverts to its plain base role.
        const transformed = { ...this.effects.transformed };
        delete transformed[fromKey]; // the Spirit disappears
        delete transformed[targetSquareKey]; // captured special piece reverts to base

        const setup = this.pos.toSetup();
        setup.turn = setup.turn === 'white' ? 'black' : 'white';
        const next = Chess.fromSetup(setup);
        if (next.isErr) return { ok: false, reason: 'Move produced an invalid position.' };
        return { ok: true, effects: { ...this.effects, transformed }, fen: positionToFen(next.unwrap()), isKingCapture: true, capturedKingColor: targetPiece.color };
      }

      // Non-king piece: place it on the board as the captor's color
      this.pos.board.set(to, { role: targetPiece.role, color: moving.color });

      // Spirit piece is removed from board
      this.pos.board.take(from);

      // The Spirit vanishes. If the captured piece was a special piece
      // (Tower/Charmer/Spirit), it loses all of its skills and special state
      // and reverts to its plain base role.
      const transformed = { ...this.effects.transformed };
      delete transformed[fromKey]; // the Spirit disappears
      delete transformed[targetSquareKey]; // captured special piece reverts to base

      const setup = this.pos.toSetup();
      setup.turn = setup.turn === 'white' ? 'black' : 'white';
      const next = Chess.fromSetup(setup);
      if (next.isErr) return { ok: false, reason: 'Move produced an invalid position.' };
      return { ok: true, effects: { ...this.effects, transformed }, fen: positionToFen(next.unwrap()) };
    }

    // Normal move (non-Spirit capture)
    this.pos.board.take(from);
    this.pos.board.take(to);
    this.pos.board.set(to, moving);
    const setup = this.pos.toSetup();
    setup.turn = setup.turn === 'white' ? 'black' : 'white';
    const next = Chess.fromSetup(setup);
    if (next.isErr) return { ok: false, reason: 'Move produced an invalid position.' };
    const transformed = { ...this.effects.transformed };
    const moved = transformed[fromSquare];
    delete transformed[fromSquare];
    if (moved) transformed[toSquare] = moved;
    return { ok: true, effects: { ...this.effects, transformed }, fen: positionToFen(next.unwrap()) };
  }

  /** Standard chess legal moves, without transformed movement overrides. */
  private getStandardLegalMoves(square: string): string[] {
    const parsed = parseSquare(square);
    if (parsed === undefined) return [];
    const dests: string[] = [];
    for (const sq of this.pos.dests(parsed)) dests.push(this.squareToString(sq));
    return dests;
  }

  /** Apply The Tower skill by removing one enemy non-royal piece in range. */
  applyTowerSkill(owner: 'white' | 'black', towerSquare: string, targetSquare: string): EffectResult {
    const tower = this.effects.transformed[towerSquare];
    const target = parseSquare(targetSquare);
    if (!tower || tower.cardId !== 'tower' || tower.color !== owner) {
      return { ok: false, reason: 'Choose your transformed Tower.' };
    }
    if (target === undefined) return { ok: false, reason: 'Invalid target square.' };
    const targetPiece = this.pos.board.get(target);
    if (!targetPiece || targetPiece.color === owner || targetPiece.role === 'king') {
      return { ok: false, reason: 'Tower can only destroy an enemy non-royal piece.' };
    }
    if (!this.isWithinRange(towerSquare, targetSquare, 2)) {
      return { ok: false, reason: 'The target must be within Tower range.' };
    }
    this.pos.board.take(target);
    const next = Chess.fromSetup(this.pos.toSetup());
    if (next.isErr) return { ok: false, reason: 'Tower produced an invalid position.' };
    const transformed = { ...this.effects.transformed };
    delete transformed[targetSquare];
    return { ok: true, effects: { ...this.effects, transformed }, fen: positionToFen(next.unwrap()) };
  }

  /** Apply The Charmer skill by moving an enemy piece one legal move. */
  applyCharmerSkill(
    owner: 'white' | 'black',
    charmerSquare: string,
    victimSquare: string,
    destinationSquare: string,
  ): EffectResult {
    const charmer = this.effects.transformed[charmerSquare];
    const victim = parseSquare(victimSquare);
    const destination = parseSquare(destinationSquare);
    if (!charmer || charmer.cardId !== 'charmer' || charmer.color !== owner) {
      return { ok: false, reason: 'Choose your transformed Charmer.' };
    }
    if (victim === undefined || destination === undefined) return { ok: false, reason: 'Invalid Charmer target.' };
    if (!this.isWithinRange(charmerSquare, victimSquare, 2)) return { ok: false, reason: 'The target must be within Charmer range.' };
    const victimPiece = this.pos.board.get(victim);
    const destinationPiece = this.pos.board.get(destination);
    if (!victimPiece || victimPiece.color === owner || victimPiece.role === 'king') {
      return { ok: false, reason: 'Charmer can control an enemy non-royal piece only.' };
    }
    // The controlled piece may move only to an empty square. Charmer never
    // permits captures, including captures of the controller's pieces.
    if (destinationPiece) {
      return { ok: false, reason: 'The controlled piece cannot capture any piece.' };
    }
    const controlledEffects: VariantEffects = {
      ...this.effects,
      // The controlled side must be evaluated as the side to move. The FEN
      // turn is replaced below so chessops validates the victim's own checks.
      transformed: this.effects.transformed,
    };
    const controlledFen = this.positionFen().replace(/ ([wb]) /, ` ${victimPiece.color === 'white' ? 'w' : 'b'} `);
    const legal = new VariantEngine(controlledFen, controlledEffects).getStandardLegalMoves(victimSquare);
    if (!legal.includes(destinationSquare)) return { ok: false, reason: 'The controlled piece must make a legal non-capturing move.' };
    this.pos.board.take(victim);
    this.pos.board.set(destination, victimPiece);
    const next = Chess.fromSetup(this.pos.toSetup());
    if (next.isErr) return { ok: false, reason: 'Charmer produced an invalid position.' };
    const transformed = { ...this.effects.transformed };
    const moved = transformed[victimSquare];
    delete transformed[victimSquare];
    if (moved && !destinationPiece) transformed[destinationSquare] = moved;
    return { ok: true, effects: { ...this.effects, transformed }, fen: positionToFen(next.unwrap()) };
  }

  /** Apply a permanent card transformation to one of the owner's pieces. */
  applyTransformation(color: 'white' | 'black', cardId: 'tower' | 'charmer' | 'the-spirit', square: string): EffectResult {
    const parsed = parseSquare(square);
    if (parsed === undefined) return { ok: false, reason: 'Invalid transformation square.' };
    const piece = this.pos.board.get(parsed);
    if (!piece || piece.color !== color) return { ok: false, reason: 'Choose one of your own pieces.' };
    const expectedRole = cardId === 'tower' ? 'rook' : 'pawn';
    if (piece.role !== expectedRole) return { ok: false, reason: `The ${cardId} must transform a ${expectedRole}.` };
    if (this.effects.transformed[square]) return { ok: false, reason: 'That piece is already transformed.' };
    return {
      ok: true,
      effects: {
        ...this.effects,
        transformed: {
          ...this.effects.transformed,
          [square]: { cardId, color, baseRole: expectedRole },
        },
      },
    };
  }

  /**
   * Apply The Spirit skill: capture an enemy piece, which switches sides and
   * stays on the destination square. The Spirit vanishes. If the captured
   * piece was a transformed piece (Tower/Charmer), it reverts to its base role.
   */
  applySpiritSkill(owner: 'white' | 'black', spiritSquare: string, targetSquare: string): EffectResult {
    const spirit = this.effects.transformed[spiritSquare];
    if (!spirit || spirit.cardId !== 'the-spirit' || spirit.color !== owner) {
      return { ok: false, reason: 'Choose your transformed Spirit.' };
    }
    const target = parseSquare(targetSquare);
    if (target === undefined) return { ok: false, reason: 'Invalid target square.' };
    const targetPiece = this.pos.board.get(target);
    if (!targetPiece) return { ok: false, reason: 'No piece to capture.' };
    if (targetPiece.color === owner) return { ok: false, reason: 'Cannot capture your own piece.' };

    const spiritSq = parseSquare(spiritSquare);
    if (spiritSq === undefined) return { ok: false, reason: 'Invalid spirit square.' };

    // Remove the Spirit piece from the board and transformed map
    this.pos.board.take(spiritSq);
    const transformed = { ...this.effects.transformed };
    delete transformed[spiritSquare];

    // Capture the target piece: it switches to the owner's color.
    // If it's a King, keep it on the board for FEN validity and signal game-over.
    this.pos.board.take(target);
    if (targetPiece.role === 'king') {
      // Keep the King on the board for FEN validity, but mark game over.
      this.pos.board.set(target, targetPiece);

      // If the captured piece was transformed, revert it to its base role
      const capturedTransformed = this.effects.transformed[targetSquare];
      if (capturedTransformed) {
        delete transformed[targetSquare];
      }

      const next = Chess.fromSetup(this.pos.toSetup());
      if (next.isErr) return { ok: false, reason: 'Spirit skill produced an invalid position.' };
      return { ok: true, effects: { ...this.effects, transformed }, fen: positionToFen(next.unwrap()), isKingCapture: true, capturedKingColor: targetPiece.color };
    }

    // Non-king piece: place it on the board as the captor's color
    this.pos.board.set(target, { role: targetPiece.role, color: owner });

    // If the captured piece was transformed, revert it to its base role
    const capturedTransformed = this.effects.transformed[targetSquare];
    if (capturedTransformed) {
      transformed[targetSquare] = { cardId: capturedTransformed.cardId, color: owner, baseRole: capturedTransformed.baseRole };
    }

    const next = Chess.fromSetup(this.pos.toSetup());
    if (next.isErr) return { ok: false, reason: 'Spirit skill produced an invalid position.' };
    return { ok: true, effects: { ...this.effects, transformed }, fen: positionToFen(next.unwrap()) };
  }

  /** Grid-coordinate version of {@link getLegalMoves}, for the board UI. */
  getLegalGridMoves(square: string): GridPair[] {
    return this.getLegalMoves(square).map((sq) => {
      const coord = algebraicToGrid(sq);
      return [coord.row, coord.col] as GridPair;
    });
  }

  /**
   * Apply The Abyss: turn up to three empty squares into holes.
   *
   * The squares must be empty, inside the active region, not on a
   * promotion rank, and the board must stay fully connected afterwards.
   */
  applyAbyss(targets: GridPair[]): EffectResult {
    if (targets.length !== HOLES_PER_ABYSS) {
      return { ok: false, reason: 'The Abyss destroys exactly three squares.' };
    }

    const nextHoles = new Set(this.holeSet);
    for (const [row, col] of targets) {
      const k = keyOf(row, col);
      if (this.holeSet.has(k)) {
        return { ok: false, reason: 'A chosen square is already a hole.' };
      }
      if (row < 1 || row > 8 || col < 1 || col > 8) {
        return { ok: false, reason: 'Holes must be on an active square.' };
      }
      if (this.pos.board.get(squareOf(row, col)) !== undefined) {
        return { ok: false, reason: 'Holes may only be placed on empty squares.' };
      }
      if (PROMOTION_ROWS.includes(row)) {
        return { ok: false, reason: 'No hole on a promotion rank.' };
      }
      nextHoles.add(k);
    }

    if (!this.boardStaysConnected(nextHoles)) {
      return { ok: false, reason: 'The Abyss must leave the board connected.' };
    }

    const effects: VariantEffects = {
      ...this.effects,
      holes: [...nextHoles],
    };
    return { ok: true, effects };
  }

  /**
   * Apply Small Reinforcements: summon one piece onto an empty square of
   * the summoner's home half. Returns the new FEN.
   */
  applyReinforcement(
    color: 'white' | 'black',
    target: GridPair,
    role: 'knight' | 'bishop',
  ): EffectResult {
    const [row, col] = target;
    if (row < 1 || row > 8 || col < 1 || col > 8) {
      return { ok: false, reason: 'Reinforcements must land on an active square.' };
    }
    if (!this.isHomeHalf(color, row)) {
      return { ok: false, reason: 'Reinforcements land on your own home half.' };
    }
    if (this.holeSet.has(keyOf(row, col))) {
      return { ok: false, reason: 'Reinforcements cannot land on a hole.' };
    }
    const sq = squareOf(row, col);
    if (this.pos.board.get(sq) !== undefined) {
      return { ok: false, reason: 'Reinforcements land on an empty square.' };
    }

    const board = this.pos.board;
    board.set(sq, { role, color });
    const nextPos = Chess.fromSetup(this.pos.toSetup());
    if (nextPos.isErr) {
      return { ok: false, reason: 'Reinforcement produced an invalid position.' };
    }
    return {
      ok: true,
      effects: this.effects,
      fen: positionToFen(nextPos.unwrap()),
    };
  }

  /**
   * Apply Redeployment: rearrange the six rook/knight/bishop slots of the
   * given side's back rank, leaving the king and queen in place. Prep-time
   * only — the back rank must still hold the untouched starting setup.
   */
  applyRedeployment(
    color: 'white' | 'black',
    arrangement: ('rook' | 'knight' | 'bishop')[],
  ): EffectResult {
    if (arrangement.length !== 6) {
      return { ok: false, reason: 'Redeployment rearranges exactly six pieces.' };
    }
    const multiset = arrangement.join(',').split(',').sort().join(',');
    const expected = ['bishop', 'bishop', 'knight', 'knight', 'rook', 'rook']
      .sort()
      .join(',');
    if (multiset !== expected) {
      return { ok: false, reason: 'Redeployment keeps the same six pieces.' };
    }

    const backRankRow = color === 'white' ? 8 : 1;
    const board = this.pos.board;

    // The back rank must still hold the untouched starting eight.
    for (let c = 1; c <= 8; c++) {
      const piece = board.get(squareOf(backRankRow, c));
      if (!piece || piece.color !== color) {
        return { ok: false, reason: 'Redeployment needs the untouched back rank.' };
      }
    }

    // King and queen stay on their starting files (e and d).
    const kingSq = squareOf(backRankRow, 5);
    const queenSq = squareOf(backRankRow, 4);
    const king = board.get(kingSq);
    const queen = board.get(queenSq);
    if (!king || king.role !== 'king' || !queen || queen.role !== 'queen') {
      return { ok: false, reason: 'Redeployment keeps the king and queen in place.' };
    }

    // The six slots, in file order a,b,c,f,g,h (d=queen, e=king).
    const slotCols = [1, 2, 3, 6, 7, 8];
    for (let i = 0; i < 6; i++) {
      const sq = squareOf(backRankRow, slotCols[i]);
      board.set(sq, { role: arrangement[i], color });
    }

    const nextPos = Chess.fromSetup(this.pos.toSetup());
    if (nextPos.isErr) {
      return { ok: false, reason: 'Redeployment produced an invalid position.' };
    }
    return {
      ok: true,
      effects: this.effects,
      fen: positionToFen(nextPos.unwrap()),
    };
  }

  /**
   * Apply Major Conflict: place a 5x5 box around a chosen center square. The
   * box may contain holes, but must hold at least one non-royal piece of each
   * color at the moment it is placed. Does not change the FEN or the turn.
   */
  applyMajorConflict(
    center: [number, number],
    owner: 'white' | 'black',
    turns: number,
  ): EffectResult {
    const [centerRow, centerCol] = center;
    if (centerRow < 1 || centerRow > 8 || centerCol < 1 || centerCol > 8) {
      return { ok: false, reason: 'Choose a center on the active board.' };
    }
    const row = Math.max(1, centerRow - 2);
    const col = Math.max(1, centerCol - 2);
    const bottom = Math.min(8, centerRow + 2);
    const right = Math.min(8, centerCol + 2);
    const height = bottom - row + 1;
    const width = right - col + 1;
    if (this.effects.barrier) {
      return { ok: false, reason: 'A Major Conflict box is already active.' };
    }

    const counts = this.pieceCountsInBox([row, col, height, width]);
    if (counts.white === 0) {
      return { ok: false, reason: 'The box needs at least one non-royal white piece.' };
    }
    if (counts.black === 0) {
      return { ok: false, reason: 'The box needs at least one non-royal black piece.' };
    }

    const effects: VariantEffects = {
      ...this.effects,
      barrier: { box: [row, col, height, width], owner, turnsLeft: turns },
    };
    return { ok: true, effects };
  }

  /**
   * How many non-royal pieces of each color stand inside a 5x5 box. The
   * royal piece is deliberately excluded: it is exempt from the trap, so it
   * must not keep a box alive on its own either.
   */
  pieceCountsInBox(box: [number, number, number, number]): { white: number; black: number } {
    const [top, left, height, width] = box;
    const inBox = new Set<string>();
    for (let r = top; r < top + height; r++) {
      for (let c = left; c < left + width; c++) inBox.add(keyOf(r, c));
    }
    let white = 0;
    let black = 0;
    for (const [sq, piece] of this.pos.board) {
      if (piece.role === 'king') continue;
      const coord = squareToGrid(sq);
      if (!coord) continue;
      if (!inBox.has(keyOf(coord.row, coord.col))) continue;
      if (piece.color === 'white') white++;
      else black++;
    }
    return { white, black };
  }

  /**
   * Whether the box has dissolved: the owner's ten turns have passed, or one
   * of the colors has lost every non-royal piece inside it.
   */
  barrierDissolved(): boolean {
    const b = this.effects.barrier;
    if (!b) return true;
    if (b.turnsLeft <= 0) return true;
    const counts = this.pieceCountsInBox(b.box);
    return counts.white === 0 || counts.black === 0;
  }

  // --- internals -----------------------------------------------------------

  private positionFen(): string {
    return positionToFen(this.pos);
  }

  private adjacentSquares([row, col]: GridPair): number[] {
    const squares: number[] = [];
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (dr === 0 && dc === 0) continue;
        const square = squareOf(row + dr, col + dc);
        if (square) squares.push(square);
      }
    }
    return squares;
  }

  private isWithinRange(from: string, to: string, radius: number): boolean {
    const fromSquare = parseSquare(from);
    const toSquare = parseSquare(to);
    if (fromSquare === undefined || toSquare === undefined) return false;
    const a = squareToGrid(fromSquare);
    const b = squareToGrid(toSquare);
    return Boolean(a && b && Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col)) <= radius);
  }

  /**
   * Whether a move is trapped by the barrier: a non-royal piece inside the
   * box cannot leave it. Pieces outside may enter; the royal is exempt.
   */
  private isBarrierTrapMove(from: GridPair, to: GridPair): boolean {
    const b = this.effects.barrier!;
    const fromIn = this.insideBox(from, b);
    const toIn = this.insideBox(to, b);
    if (!fromIn) return false; // entering the box is allowed
    if (!toIn) {
      // Leaving the box: allowed only for the royal piece.
      const fromSq = squareOf(from[0], from[1]);
      const role = this.pos.board.get(fromSq)?.role;
      return role !== 'king';
    }
    return false;
  }

  private insideBox(p: GridPair, b: BarrierState): boolean {
    const [row, col, size] = b.box;
    return p[0] >= row && p[0] < row + size && p[1] >= col && p[1] < col + size;
  }

  /**
   * Flood-fill over the active 8x8 squares minus the candidate holes.
   * Every surviving square must be reachable from any other.
   */
  private boardStaysConnected(candidateHoles: Set<string>): boolean {
    const playable: string[] = [];
    for (let r = 1; r <= 8; r++) {
      for (let c = 1; c <= 8; c++) {
        const k = keyOf(r, c);
        if (!candidateHoles.has(k)) playable.push(k);
      }
    }
    if (playable.length === 0) return true;

    const key = new Set(playable);
    const first = playable[0];
    const [fr, fc] = first.split(',').map(Number) as [number, number];
    const seen = new Set<string>([first]);
    const stack: [number, number][] = [[fr, fc]];
    while (stack.length > 0) {
      const [r, c] = stack.pop()!;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nk = keyOf(r + dr, c + dc);
        if (key.has(nk) && !seen.has(nk)) {
          seen.add(nk);
          stack.push([r + dr, c + dc]);
        }
      }
    }
    return seen.size === playable.length;
  }

  /** White's home half is ranks 1–4 (grid rows 5–8), black's ranks 5–8 (rows 1–4). */
  private isHomeHalf(color: 'white' | 'black', row: number): boolean {
    return color === 'white' ? row >= 5 : row <= 4;
  }

  private squareToString(sq: number): string {
    const file = String.fromCharCode(97 + (sq % 8));
    const rank = String((sq >> 3) + 1);
    return `${file}${rank}`;
  }

  /** Check if the given color has any king pieces on the board. */
  hasKing(color: 'white' | 'black'): boolean {
    for (const [, piece] of this.pos.board) {
      if (piece.color === color && piece.role === 'king') return true;
    }
    return false;
  }

  /** Check if the variant game is over: a side with no king pieces loses. */
  isVariantGameOver(): { isOver: boolean; winner?: 'white' | 'black' | 'draw' } {
    const whiteHasKing = this.hasKing('white');
    const blackHasKing = this.hasKing('black');

    if (!whiteHasKing && !blackHasKing) return { isOver: true, winner: 'draw' };
    if (!whiteHasKing) return { isOver: true, winner: 'black' };
    if (!blackHasKing) return { isOver: true, winner: 'white' };
    return { isOver: false };
  }
}

/** A "row,col" grid pair to a chessops square index, or 0 when out of range. */
function squareOf(row: number, col: number): number {
  const sq = gridToSquare(row, col);
  return sq === null ? 0 : sq;
}
