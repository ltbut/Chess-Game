import { describe, expect, it } from 'vitest';
import { transformedAfterMoveState } from './roomService';
import type { TransformedPiece } from '../types/room';

const tower: TransformedPiece = { cardId: 'tower', color: 'white', baseRole: 'rook' };
const charmer: TransformedPiece = { cardId: 'charmer', color: 'black', baseRole: 'pawn' };

describe('roomService transformed-state persistence', () => {
  it('moves a transformed piece with its board square', () => {
    expect(transformedAfterMoveState({ a1: tower }, 'a1', 'a3', false)).toEqual({ a3: tower });
  });

  it('removes a transformed piece when it is captured', () => {
    expect(transformedAfterMoveState({ a3: tower }, 'b1', 'a3', true)).toEqual({});
  });

  it('removes the captured special piece when another piece moves onto it', () => {
    expect(transformedAfterMoveState({ a3: tower, h7: charmer }, 'b2', 'a3', true)).toEqual({ h7: charmer });
  });

  it('lets a transformed mover replace a captured special destination', () => {
    expect(transformedAfterMoveState({ b2: charmer, a3: tower }, 'b2', 'a3', true)).toEqual({ a3: charmer });
  });
});
