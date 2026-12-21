import { castlingSide, Chess, type Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import type { Move } from 'chessops/types';
import { kingCastlesTo, makeUci, parseUci } from 'chessops/util';
import type { Color, Evaluation } from '../types';

/**
 * A legal move in the notation the engine uses. chessops writes castling as the king
 * taking its own rook (e1h1), Stockfish as the king's real move (e1g1).
 */
export function standardUci(position: Position, move: Move): string {
  const side = castlingSide(position, move);
  return makeUci(side ? { ...move, to: kingCastlesTo(position.turn, side) } : move);
}

/** Reads a FEN that is known to be valid. */
export const positionFrom = (fen: string) => Chess.fromSetup(parseFen(fen).unwrap()).unwrap();

export interface PlayedMove {
  uci: string;
  san: string;
  color: Color;
  /** 1 for White's and Black's first moves, 2 for their second, and so on. */
  number: number;
}

export interface Replay {
  /** One entry per position, starting with the initial one. */
  fens: string[];
  moves: PlayedMove[];
  /** Set when the last position ends the game by rule. */
  end: 'checkmate' | 'draw' | null;
}

/** Plays the moves, from the starting position by default. Null if any of them is illegal. */
export function replay(ucis: string[], start?: string): Replay | null {
  const position = start ? positionFrom(start) : Chess.default();
  const fens = [makeFen(position.toSetup())];
  const moves: PlayedMove[] = [];
  for (const uci of ucis) {
    const move = parseUci(uci);
    if (!move || !position.isLegal(move)) return null;
    const { turn: color, fullmoves: number } = position;
    moves.push({ uci, color, number, san: makeSanAndPlay(position, move) });
    fens.push(makeFen(position.toSetup()));
  }
  let end: Replay['end'] = null;
  if (position.isCheckmate()) end = 'checkmate';
  else if (position.isStalemate() || position.isInsufficientMaterial()) end = 'draw';
  return { fens, moves, end };
}

/** An engine line as numbered text, e.g. "12. Nf3 Nc6 13. d4". */
export function lineToText(fen: string, ucis: string[], limit = 6): string {
  const position = positionFrom(fen);
  const parts: string[] = [];
  for (const [index, uci] of ucis.slice(0, limit).entries()) {
    const move = parseUci(uci);
    if (!move || !position.isLegal(move)) break;
    if (position.turn === 'white') parts.push(`${position.fullmoves}.`);
    else if (index === 0) parts.push(`${position.fullmoves}...`);
    parts.push(makeSanAndPlay(position, move));
  }
  return parts.join(' ');
}

export function moveToSan(fen: string, uci: string | undefined): string | null {
  const move = uci ? parseUci(uci) : undefined;
  if (!move) return null;
  const position = positionFrom(fen);
  return position.isLegal(move) ? makeSanAndPlay(position, move) : null;
}

/** The score of a finished game, which needs no engine. Null while play can go on. */
export function finalEvaluation(fen: string): Evaluation | null {
  const position = positionFrom(fen);
  if (!position.isEnd()) return null;
  const winner = position.outcome()?.winner;
  return {
    score: winner ? { type: 'mate', value: winner === 'white' ? 1 : -1 } : { type: 'cp', value: 0 },
    line: [],
    nodes: Number.MAX_SAFE_INTEGER,
  };
}
