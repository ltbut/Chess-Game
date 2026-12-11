import { describe, expect, it } from 'vitest';
import {
  CARD_CATALOG,
  DECK_SIZE,
  getCard,
  isValidDeck,
} from './catalog';

describe('card catalog', () => {
  it('lists all catalog cards', () => {
    // The catalog now includes the 6 launch-pool cards plus 2 additional cards
    // (shadow-horseman and the-spirit) which share gold/silver colors
    expect(CARD_CATALOG).toHaveLength(8);
    const colors = new Set(CARD_CATALOG.map((c) => c.color));
    expect(colors.size).toBe(6);
  });

  it('resolves cards by id', () => {
    expect(getCard('tower')?.name).toBe('The Tower');
    expect(getCard('major-conflict')?.points).toBe(5);
    expect(getCard('the-spirit')?.name).toBe('The Spirit');
    expect(getCard('shadow-horseman')?.name).toBe('Shadow Horseman');
    expect(getCard('does-not-exist')).toBeUndefined();
  });

  it('marks the transformable cards with their sprite', () => {
    expect(getCard('tower')?.transformedSprite).toBe('the-tower');
    expect(getCard('charmer')?.transformedSprite).toBe('the-charmer');
    expect(getCard('the-spirit')?.transformedSprite).toBe('the-spirit');
    expect(getCard('abyss')?.transformedSprite).toBeUndefined();
  });
});

describe('deck validation', () => {
  it('accepts up to three different-color cards', () => {
    expect(isValidDeck(['tower', 'charmer', 'abyss'])).toBe(true);
    expect(isValidDeck(['tower'])).toBe(true);
  });

  it('allows an empty deck', () => {
    expect(isValidDeck([])).toBe(true);
  });

  it('rejects more than three cards', () => {
    expect(isValidDeck(CARD_CATALOG.map((c) => c.id))).toBe(false);
    expect(DECK_SIZE).toBe(3);
  });

  it('rejects duplicate ids', () => {
    expect(isValidDeck(['tower', 'tower'])).toBe(false);
  });

  it('rejects two cards of the same color', () => {
    // The catalog now has multiple cards of the same color (e.g., gold: tower + shadow-horseman)
    // isValidDeck should still reject decks with two cards of the same color
    expect(isValidDeck(['tower', 'shadow-horseman'])).toBe(false);
    expect(isValidDeck(['charmer', 'the-spirit'])).toBe(false);
    expect(isValidDeck(['tower', 'unknown', 'tower'])).toBe(false);
  });

  it('rejects unknown card ids', () => {
    expect(isValidDeck(['tower', 'not-a-card'])).toBe(false);
  });
});
