/**
 * Pure logic for in-game card actions.
 *
 * Everything here is a plain function over plain data so the card rules can
 * be unit-tested without a database. The service layer (`roomService`) calls
 * these helpers, applies the effect through the `VariantEngine`, and writes
 * the result in one atomic patch.
 *
 * The Abyss is a free action: using it does not flip the turn, and it is
 * reusable — it goes on a 15-turn cooldown owned by the player who used it.
 * Small Reinforcements is a one-shot that consumes the turn.
 */

import { getCard } from '../cards/catalog';
import type { Room, RoomCardSide } from '../types/room';

/** Full moves after which cards unlock (GDD opening lock: from move 6). */
export const CARD_OPENING_LOCK_FULL_MOVES = 6;

/** How many of the user's own turns The Abyss stays on cooldown. */
export const ABYSS_COOLDOWN_TURNS = 15;

/** The ids of card actions implemented in-game. */
export type InGameCardId = 'abyss' | 'small-reinforcements' | 'major-conflict' | 'tower' | 'charmer' | 'the-spirit';


/** The stable ids of the card actions. */
export const REINFORCEMENTS_CARD_ID = 'small-reinforcements';
export const MAJOR_CONFLICT_CARD_ID = 'major-conflict';
export const TOWER_CARD_ID = 'tower';
export const CHARMER_CARD_ID = 'charmer';
export const SPIRIT_CARD_ID = 'the-spirit';
export const MAJOR_CONFLICT_TURNS = 10;

/** How many of the owner's turns the Tower skill stays on cooldown. */
export const TOWER_COOLDOWN_TURNS = 3;
/** How many of the owner's turns the Charmer skill stays on cooldown. */
export const CHARMER_COOLDOWN_TURNS = 6;

/**
 * Below this clock the Small Reinforcements card may be used. The card is a
 * one-shot that consumes the turn, so the threshold is the whole gate — there
 * is no opening lock.
 */
export const REINFORCEMENTS_CLOCK_THRESHOLD_MS = 300_000;

/**
 * Rewrite the FEN of a position so it reflects that `color` has just consumed
 * a turn: flip the side to move to the opponent (FEN uses 'w'/'b', not the
 * full words — an invalid field makes the whole FEN unreadable) and advance
 * the full-move counter when Black's half just finished (the FEN convention:
 * the full-move number increments after Black's move). The half-move clock is
 * left untouched; it only resets on a capture or pawn move, which a summon
 * is not.
 */
export function withTurnConsumed(fen: string, color: 'white' | 'black'): string {
  const fields = fen.split(' ');
  fields[1] = color === 'white' ? 'b' : 'w';
  fields[5] =
    color === 'black' ? String((Number(fields[5]) || 1) + 1) : String(Number(fields[5]) || 1);
  return fields.join(' ');
}

/**
 * Realtime Database returns arrays as objects with numeric keys ("0", "1" …),
 * and drops empty containers on read. Normalise either shape back into a
 * plain array of ids.
 */
export function toIdArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === 'string');
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .map(Number)
      .filter((n) => Number.isInteger(n))
      .sort((a, b) => a - b);
    if (
      keys.length > 0 &&
      keys.every((k, i) => k === i) &&
      keys.every((k) => typeof record[String(k)] === 'string')
    ) {
      return keys.map((k) => record[String(k)] as string);
    }
  }
  return [];
}

/** The remaining cooldown of a card: 0 when absent or ready. */
export function cooldownOf(
  side: RoomCardSide | undefined,
  cardId: InGameCardId,
): number {
  const value = side?.cooldowns?.[cardId];
  return typeof value === 'number' && value > 0 ? Math.floor(value) : 0;
}

/** Whether the card is in this side's deck. */
export function cardInDeck(
  side: RoomCardSide | undefined,
  cardId: InGameCardId,
): boolean {
  return toIdArray(side?.deck).includes(cardId);
}

/** Whether the card is already recorded as used on this side (one-shot cards). */
export function cardUsed(
  side: RoomCardSide | undefined,
  cardId: InGameCardId,
): boolean {
  return toIdArray(side?.used).includes(cardId);
}

/**
 * Why a card action may not be started now, or null when it may.
 *
 * This answers "can this player begin using the card" — it does not validate
 * the chosen target squares (the engine does that against the position). The
 * per-card gates:
 *   - The Abyss: locked during the opening, then reusable on a 15-turn cooldown.
 *   - Small Reinforcements: a one-shot, available only while the owner's clock
 *     is below the threshold (no opening lock, no cooldown).
 */
export function cardUnavailableReason(
  room: Room,
  color: 'white' | 'black',
  cardId: InGameCardId,
  action: 'transform' | 'skill' = 'skill',
): string | null {
  const boardState = room.boardState;
  if (!boardState) return 'The game has not started yet.';
  if (room.metadata.status !== 'in_progress') return 'The game is over.';
  if (boardState.turn !== color) return 'It is not your turn.';
  const side = room.cardState[color];
  const card = getCard(cardId);
  if (!card) return 'That card is not in the catalog.';
  if (!cardInDeck(side, cardId)) return 'That card is not in your deck.';

  if (cardId === MAJOR_CONFLICT_CARD_ID) {
    if (cardUsed(side, cardId)) return `${card.name} has already been used.`;
    if (boardState.variantState?.barrier) {
      return 'A Major Conflict box is already active.';
    }
    return null;
  }

  if (cardId === REINFORCEMENTS_CARD_ID) {
    if (cardUsed(side, cardId)) return `${card.name} has already been used.`;
    const clockMs = room.players[color]?.timeRemainingMs ?? 0;
    if (clockMs >= REINFORCEMENTS_CLOCK_THRESHOLD_MS) {
      const minutes = REINFORCEMENTS_CLOCK_THRESHOLD_MS / 60_000;
      return `Available once your clock is under ${minutes} minutes.`;
    }
    return null;
  }

  if (cardId === TOWER_CARD_ID || cardId === CHARMER_CARD_ID) {
    const transformed = boardState.variantState?.transformed ?? {};
    const hasPiece = Object.values(transformed).some(
      (piece) => piece.cardId === cardId && piece.color === color,
    );
    if (action === 'transform' && cardUsed(side, cardId)) return `${card.name} has already been used.`;
    if (!hasPiece) return null;
  }

  // The Abyss and transformed-card skills use the opening lock + cooldown.
  if (boardState.fullMoveNumber < CARD_OPENING_LOCK_FULL_MOVES) {
    return `Cards unlock from move ${CARD_OPENING_LOCK_FULL_MOVES}.`;
  }
  if (cardId === SPIRIT_CARD_ID && cardUsed(side, cardId)) return `${card.name} has already been used.`;
  const cooldown = cooldownOf(side, cardId);
  if (cooldown > 0) return `${card.name} is on cooldown: ${cooldown} turns.`;
  return null;
}

/**
 * The cooldowns to write after one of the player's normal moves: every deck
 * card still cooling down drops by one. Returns a sparse map of only the
 * keys that must change.
 */
export function tickCooldowns(
  side: RoomCardSide | undefined,
): Record<string, number> {
  const next: Record<string, number> = {};
  const deck = toIdArray(side?.deck);
  if (deck.length === 0) return next;
  for (const cardId of deck) {
    const remaining = cooldownOf(side, cardId as InGameCardId);
    if (remaining > 0) next[cardId] = remaining - 1;
  }
  return next;
}
