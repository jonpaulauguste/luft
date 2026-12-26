import { INITIAL_FEN } from 'chessops/fen';
import { describe, expect, it } from 'vitest';
import { materialLead } from '../src/lib/analysis/material';

describe('material on the board', () => {
  it('is level at the start', () => {
    expect(materialLead(INITIAL_FEN)).toBe(0);
  });
  it('is positive when White is ahead and negative when Black is', () => {
    expect(materialLead('4k3/8/8/8/8/8/P7/R3K3 w - - 0 1')).toBe(6);
    expect(materialLead('q3k3/8/8/8/8/8/8/R3K3 w - - 0 1')).toBe(-4);
  });
  it('counts a knight and a bishop the same', () => {
    expect(materialLead('2b1k3/8/8/8/8/8/8/4K1N1 w - - 0 1')).toBe(0);
  });
  it('reads only the board, not the rest of the FEN', () => {
    expect(materialLead('4k3/8/8/8/8/8/8/R3K3 b Qq - 0 1')).toBe(5);
  });
});
