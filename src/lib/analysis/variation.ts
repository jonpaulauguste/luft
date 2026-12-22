import { parseSquare, parseUci } from 'chessops/util';
import { positionFrom, standardUci } from './position';

/** Moves you're trying out, and how many of them are on the board. */
export interface Variation {
  moves: string[];
  at: number;
}

export const EMPTY: Variation = { moves: [], at: 0 };

/** Plays a move where you are. Repeating the next move keeps what follows; any other replaces it. */
export function extend({ moves, at }: Variation, uci: string): Variation {
  if (moves[at] === uci) return { moves, at: at + 1 };
  return { moves: [...moves.slice(0, at), uci], at: at + 1 };
}

/** Lays out a line from where you are, without stepping into it. */
export const append = ({ moves, at }: Variation, line: string[]): Variation => ({
  moves: [...moves.slice(0, at), ...line],
  at,
});

export const step = ({ moves, at }: Variation, by: number): Variation => ({
  moves,
  at: Math.min(moves.length, Math.max(0, at + by)),
});

export type Promotion = 'queen' | 'rook' | 'bishop' | 'knight';
const LETTERS: Record<Promotion, string> = { queen: 'q', rook: 'r', bishop: 'b', knight: 'n' };

export function isPromotion(fen: string, from: string, to: string): boolean {
  return /[18]$/.test(to) && positionFrom(fen).board.getRole(parseSquare(from as 'a1')) === 'pawn';
}

/** A move made on the board, as the engine writes it. */
export function boardMove(fen: string, from: string, to: string, promotion?: Promotion): string {
  const move = parseUci(from + to + (promotion ? LETTERS[promotion] : ''))!;
  return standardUci(positionFrom(fen), move);
}
