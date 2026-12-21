import { parseSan } from 'chessops/san';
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

/** Reads a typed move such as Nf3, exd5, O-O or g1f3. Null if it isn't legal here. */
export function typedMove(fen: string, text: string): string | null {
  const position = positionFrom(fen);
  const move = parseSan(position, text.trim()) ?? parseUci(text.trim());
  return move && position.isLegal(move) ? standardUci(position, move) : null;
}
