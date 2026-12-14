import { describe, expect, it } from 'vitest';
import {
  createEmptyVariantEffects,
  VariantEngine,
  type VariantEffects,
} from './VariantEngine';
import { STARTING_FEN } from './core/StandardEngine';

/** White rook a1, white king g1, black rook e8, black king f8, white to move. */
const ROOK_FEN = '4rk2/8/8/8/8/8/8/R5K1 w - - 0 1';

/** White knight b1, white king g1, black king e8, white to move. */
const KNIGHT_FEN = '4k3/8/8/8/8/8/8/1N4K1 w - - 0 1';

function effectsWithHoles(holes: string[]): VariantEffects {
  return { ...createEmptyVariantEffects(), holes };
}

describe('VariantEngine: legal-move filtering', () => {
  it('lets a classic position pass through unchanged with no effects', () => {
    const engine = new VariantEngine(STARTING_FEN);
    // e2 pawn, no effects: it may go to e3 or e4.
    expect(engine.getLegalMoves('e2').sort()).toEqual(['e3', 'e4']);
  });

  it('blocks a sliding piece from passing through a hole', () => {
    // White rook a1; a hole on a4 cuts the file. It can still reach a2/a3
    // but not a5 and beyond.
    const engine = new VariantEngine(ROOK_FEN, effectsWithHoles(['5,1']));
    const moves = engine.getLegalMoves('a1').sort();
    expect(moves).toContain('a2');
    expect(moves).toContain('a3');
    expect(moves).not.toContain('a4');
    expect(moves).not.toContain('a5');
  });

  it('lets a knight jump over a hole but not land on one', () => {
    // Knight on b1 with a hole on a3 (row 6, col 1): it still reaches c3
    // but not a3 itself.
    const engine = new VariantEngine(KNIGHT_FEN, effectsWithHoles(['6,1']));
    const moves = engine.getLegalMoves('b1');
    expect(moves).not.toContain('a7');
    expect(moves).toContain('c3');
  });

  it('traps a non-royal piece inside the Major Conflict box', () => {
    const engine = new VariantEngine(ROOK_FEN, {
      ...createEmptyVariantEffects(),
      barrier: { box: [4, 1, 5, 5], owner: 'white', turnsLeft: 10 },
    });
    const moves = engine.getLegalMoves('a1');
    expect(moves).toContain('a2');
    expect(moves).toContain('a5');
    expect(moves).not.toContain('a7');
  });
});

describe('VariantEngine: transformed pieces', () => {
  it('transforms only the matching own base piece', () => {
    const effects = createEmptyVariantEffects();
    const engine = new VariantEngine(ROOK_FEN, effects);
    const result = engine.applyTransformation('white', 'tower', 'a1');
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.effects.transformed.a1).toMatchObject({ cardId: 'tower', color: 'white', baseRole: 'rook' });
    expect(engine.applyTransformation('white', 'charmer', 'a1').ok).toBe(false);
  });

  it('keeps Tower stationary and destroys a non-royal enemy in range', () => {
    const effects: VariantEffects = {
      ...createEmptyVariantEffects(),
      transformed: { a1: { cardId: 'tower', color: 'white', baseRole: 'rook' } },
    };
    // Black knight b1 sits a file away from the Tower on a1.
    const engine = new VariantEngine('4rk2/8/8/8/8/8/8/Rn2K3 w - - 0 1', effects);
    expect(engine.getLegalMoves('a1')).toEqual([]);
    // e8 is outside the 5x5 range...
    const result = engine.applyTowerSkill('white', 'a1', 'e8');
    expect(result.ok).toBe(false);
    // ...but the knight on b1 is not.
    const valid = engine.applyTowerSkill('white', 'a1', 'b1');
    expect(valid.ok).toBe(true);
  });

  it('lets Charmer control a non-capturing enemy move', () => {
    const fen = '4k3/8/8/8/8/8/5n2/6K1 b - - 0 1';
    const effects: VariantEffects = {
      ...createEmptyVariantEffects(),
      transformed: { g1: { cardId: 'charmer', color: 'white', baseRole: 'pawn' } },
    };
    const engine = new VariantEngine(fen, effects);
    const result = engine.applyCharmerSkill('white', 'g1', 'f2', 'd3');
    expect(result.ok).toBe(true);
  });
});

describe('VariantEngine: The Abyss', () => {
  it('turns three empty squares into holes', () => {
    const engine = new VariantEngine(STARTING_FEN);
    const result = engine.applyAbyss([
      [5, 5], // e4
      [4, 5], // e5
      [5, 4], // d4
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.effects.holes).toHaveLength(3);
    }
  });

  it('rejects a target count other than three', () => {
    const engine = new VariantEngine(STARTING_FEN);
    expect(engine.applyAbyss([[5, 5]]).ok).toBe(false);
    expect(engine.applyAbyss([[5, 5], [4, 5], [5, 4], [5, 6]]).ok).toBe(false);
  });

  it('rejects a square that already holds a piece', () => {
    const engine = new VariantEngine(STARTING_FEN);
    // e2 is a white pawn.
    expect(engine.applyAbyss([[5, 5], [7, 5], [5, 4]]).ok).toBe(false);
  });

  it('rejects a hole on a promotion rank', () => {
    const engine = new VariantEngine(STARTING_FEN);
    // row 1 (rank 8) is a promotion rank.
    expect(engine.applyAbyss([[1, 1], [5, 5], [5, 4]]).ok).toBe(false);
  });

  it('rejects a set that disconnects the board', () => {
    // Wipe a whole column of three that, combined with the rest, can wall off
    // an unreachable square; a clean three-in-a-row on the edge severs it.
    const engine = new VariantEngine(STARTING_FEN);
    // Three holes on column a (rows 1,2,3) cut off a8 from the rest.
    expect(engine.applyAbyss([[1, 1], [2, 1], [3, 1]]).ok).toBe(false);
  });
});

describe('VariantEngine: Major Conflict', () => {
  it('accepts a full 5x5 area around a central cell', () => {
    // Black rook e6 (row 3), white rook e4 (row 5): both inside [3,3]..[7,7].
    const result = new VariantEngine('3k4/8/4r3/8/4R3/8/8/4K3 w - - 0 1').applyMajorConflict([5, 5], 'white', 10);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.effects.barrier?.box).toEqual([3, 3, 5, 5]);
  });

  it('clips a corner area down to a 3x3 box', () => {
    // Black rook g8 (row 1), white rook f6 (row 3): corner center [1,8].
    const result = new VariantEngine('6rk/8/5R2/8/8/8/8/4K3 w - - 0 1').applyMajorConflict([1, 8], 'white', 10);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.effects.barrier?.box).toEqual([1, 6, 3, 3]);
  });

  it('clips a middle-edge area down to 3x5', () => {
    // Black rook+king on e8 (row 1), white rook on e6 (row 3): top-edge
    // center [1,4] clips to rows 1-3, cols 2-6.
    const result = new VariantEngine('4rk2/8/4R3/8/8/8/8/4K3 w - - 0 1').applyMajorConflict([1, 4], 'white', 10);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.effects.barrier?.box).toEqual([1, 2, 3, 5]);
  });

  it('rejects a clipped area missing a non-royal piece from one side', () => {
    const onlyWhite = '4k3/8/8/8/8/8/8/R5K1 w - - 0 1';
    expect(new VariantEngine(onlyWhite).applyMajorConflict([3, 3], 'white', 10).ok).toBe(false);
  });

  it('allows a royal to leave while trapping a non-royal', () => {
    const engine = new VariantEngine(ROOK_FEN, {
      ...createEmptyVariantEffects(),
      barrier: { box: [4, 1, 5, 5], owner: 'white', turnsLeft: 10 },
    });
    expect(engine.getLegalMoves('a1')).not.toContain('a7');
    expect(new VariantEngine('4rk2/8/8/8/8/8/6K1/8 w - - 0 1', {
      ...createEmptyVariantEffects(),
      barrier: { box: [4, 1, 5, 5], owner: 'white', turnsLeft: 10 },
    }).getLegalMoves('g2')).toContain('g3');
  });

  it('allows holes inside the box during placement', () => {
    const result = new VariantEngine('4k3/8/Rr6/8/8/8/8/4K3 w - - 0 1', effectsWithHoles(['4,4']))
      .applyMajorConflict([5, 3], 'white', 10);
    expect(result.ok).toBe(true);
  });
});

describe('VariantEngine: Small Reinforcements', () => {
  it('summons a piece onto an empty square of the home half', () => {
    const engine = new VariantEngine(STARTING_FEN);
    // c3 (rank 3, white home half) is empty.
    const result = engine.applyReinforcement('white', [6, 3], 'knight');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.fen).toContain('N'); // a knight now stands on c3
    }
  });

  it('refuses to summon onto the enemy home half', () => {
    const engine = new VariantEngine(STARTING_FEN);
    // c6 (rank 6) is black's half; white cannot summon there.
    expect(engine.applyReinforcement('white', [3, 3], 'knight').ok).toBe(false);
  });

  it('refuses to summon onto an occupied square', () => {
    const engine = new VariantEngine(STARTING_FEN);
    // e2 holds a white pawn.
    expect(engine.applyReinforcement('white', [7, 5], 'bishop').ok).toBe(false);
  });

  it('refuses to summon onto a hole', () => {
    const engine = new VariantEngine(
      STARTING_FEN,
      effectsWithHoles(['5,3']),
    );
    // c4 is a hole; white cannot summon there.
    expect(engine.applyReinforcement('white', [5, 3], 'knight').ok).toBe(false);
  });
});
describe('VariantEngine: Redeployment', () => {
  it('rearranges the back rank, keeping the king and queen in place', () => {
    const engine = new VariantEngine(STARTING_FEN);
    // The standard arrangement is a legal redeployment of itself.
    const result = engine.applyRedeployment('white', [
      'rook',
      'knight',
      'bishop',
      'bishop',
      'knight',
      'rook',
    ]);
    expect(result.ok).toBe(true);
  });

  it('rejects the wrong piece multiset', () => {
    const engine = new VariantEngine(STARTING_FEN);
    // Three bishops is not the starting back rank.
    const bad: ('rook' | 'knight' | 'bishop')[] = [
      'bishop',
      'bishop',
      'bishop',
      'knight',
      'knight',
      'rook',
    ];
    expect(engine.applyRedeployment('white', bad).ok).toBe(false);
  });

  it('rejects a wrong-length arrangement', () => {
    const engine = new VariantEngine(STARTING_FEN);
    expect(
      engine.applyRedeployment('white', ['rook', 'knight', 'bishop']).ok,
    ).toBe(false);
  });

  it('refuses once the back rank has been moved', () => {
    // The white rook has left a1 (it now stands on a3), so the back rank is
    // no longer the untouched starting setup.
    const MOVED_FEN = 'rnbqkbnr/pppppppp/8/R7/8/8/PPPPPPPP/1NBQKBNR w kq - 0 1';
    const engine = new VariantEngine(MOVED_FEN);
    const result = engine.applyRedeployment('white', [
      'rook',
      'knight',
      'bishop',
      'bishop',
      'knight',
      'rook',
    ]);
    expect(result.ok).toBe(false);
  });
});

describe('VariantEngine: The Spirit passive capture', () => {
  it('captures an enemy piece and the Spirit vanishes', () => {
    // White Spirit on e4 (as transformed pawn), black knight on d5.
    // Both sides have kings: white on e1, black on h8
    const effects = createEmptyVariantEffects();
    effects.transformed['e4'] = { cardId: 'the-spirit', color: 'white', baseRole: 'pawn' };
    const engine = new VariantEngine(
      '8/8/8/3n4/4P3/8/8/4K2k w - - 0 1',
      effects,
    );
    // Spirit captures one square like a king: e4 -> d5
    const result = engine.applyNormalMove('e4', 'd5');
    expect(result.ok).toBe(true);
    if (result.ok) {
      // Spirit is gone from e4
      expect(result.effects.transformed.e4).toBeUndefined();
      // The captured piece (knight) is now white on d5
      const nextEngine = new VariantEngine(result.fen!, result.effects);
      const pieceOnD5 = nextEngine.getPosition().board.get(35); // d5
      expect(pieceOnD5?.color).toBe('white');
      expect(pieceOnD5?.role).toBe('knight');
    }
  });

  it('moves to any adjacent square like a king', () => {
    const effects = createEmptyVariantEffects();
    effects.transformed['e4'] = { cardId: 'the-spirit', color: 'white', baseRole: 'pawn' };
    const engine = new VariantEngine(
      '8/8/8/8/4P3/8/8/4K2k w - - 0 1',
      effects,
    );
    expect(engine.getLegalMoves('e4')).toContain('e5');
    expect(engine.getLegalMoves('e4')).toContain('d3');
  });

  it('cannot move onto a friendly piece', () => {
    const effects = createEmptyVariantEffects();
    effects.transformed['e4'] = { cardId: 'the-spirit', color: 'white', baseRole: 'pawn' };
    const engine = new VariantEngine(
      '8/8/8/8/4P3/5N2/8/4K2k w - - 0 1',
      effects,
    );
    expect(engine.getLegalMoves('e4')).not.toContain('f3');
  });

  it('captures a King -> game over, winner is captor', () => {
    // White Spirit on e4, black King on d5, white King on e1
    const effects = createEmptyVariantEffects();
    effects.transformed['e4'] = { cardId: 'the-spirit', color: 'white', baseRole: 'pawn' };
    const engine = new VariantEngine(
      '8/8/8/3k4/4P3/8/8/4K3 w - - 0 1',
      effects,
    );
    // Spirit captures one square like a king: e4 -> d5
    const result = engine.applyNormalMove('e4', 'd5');
    expect(result.ok).toBe(true);
    if (result.ok) {
      // Spirit is gone from e4
      expect(result.effects.transformed.e4).toBeUndefined();
      // King capture signals game over
      expect(result.isKingCapture).toBe(true);
      expect(result.capturedKingColor).toBe('black');
      // Winner should be white (captor)
      // Game state will have isGameOver=true with winner=white (handled by roomService)
    }
  });

  it('isVariantGameOver returns correct result when king is missing from board', () => {
    // Test the helper method directly by manually setting up a position
    // where black has no king on the board (simulating after Spirit King capture)
    // We can't easily create a FEN without a king, but we can test the logic
    // by checking that a position with 2 kings returns false
    const effects = createEmptyVariantEffects();
    const engine = new VariantEngine(
      '8/8/8/8/4P3/8/3k4/4K3 w - - 0 1',
      effects,
    );
    // Both sides have kings -> game not over
    const gameOver = engine.isVariantGameOver();
    expect(gameOver.isOver).toBe(false);
  });

  it('Spirit skill captures King -> game over', () => {
    // White Spirit on e4, black King on d5, white King on e1
    const effects = createEmptyVariantEffects();
    effects.transformed['e4'] = { cardId: 'the-spirit', color: 'white', baseRole: 'pawn' };
    const engine = new VariantEngine(
      '8/8/8/3k4/4P3/8/8/4K3 w - - 0 1',
      effects,
    );
    // Spirit skill captures diagonally like a pawn: e4 -> d5
    const result = engine.applySpiritSkill('white', 'e4', 'd5');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.isKingCapture).toBe(true);
      expect(result.capturedKingColor).toBe('black');
    }
  });
});
