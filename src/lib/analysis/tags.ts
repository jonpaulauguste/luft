import type { Board } from 'chessops/board';
import { parseUci } from 'chessops/util';
import type { Color, Evaluation, Game } from '../types';
import type { JudgedMove } from './judge';
import { positionFrom } from './position';

export type Phase = 'opening' | 'middlegame' | 'endgame';
export type MistakeKind =
  'missed-mate' | 'allowed-mate' | 'lost-material' | 'missed-material' | 'positional';

const VALUES = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 } as const;
const OPENING_MOVES = 10;
/** Knights, bishops, rooks and queens left, both sides together. Same idea as Lichess. */
const ENDGAME_PIECES = 6;
/** A swing of two pawns is the smallest that means more than a pawn trade. */
const MATERIAL_SWING = 2;
/** Enough half-moves for a capture, a recapture and one more exchange. */
const LINE_PLIES = 5;

function material(board: Board, color: Color): number {
  let total = 0;
  for (const [role, value] of Object.entries(VALUES)) {
    const pieces = board.pieces(color, role as keyof typeof VALUES).size();
    const theirs = board
      .pieces(color === 'white' ? 'black' : 'white', role as keyof typeof VALUES)
      .size();
    total += value * (pieces - theirs);
  }
  return total;
}

/** Material `color` gains along a line, measured at its last quiet moment. */
export function materialGain(fen: string, line: string[], color: Color): number {
  const position = positionFrom(fen);
  const start = material(position.board, color);
  let settled = start;
  for (const uci of line.slice(0, LINE_PLIES + 1)) {
    const move = parseUci(uci);
    if (!move || !position.isLegal(move)) break;
    const capture = 'to' in move && position.board.occupied.has(move.to);
    // Before a quiet move, no exchange is in progress, so the count can be trusted.
    if (!capture) settled = material(position.board, color);
    position.play(move);
  }
  const final = material(position.board, color);
  return Math.abs(settled - start) < Math.abs(final - start) ? settled - start : final - start;
}

export function phaseOf(fen: string, moveNumber: number): Phase {
  const { board } = positionFrom(fen);
  const pieces = board.knight.union(board.bishop).union(board.rook).union(board.queen).size();
  if (pieces <= ENDGAME_PIECES) return 'endgame';
  return moveNumber <= OPENING_MOVES ? 'opening' : 'middlegame';
}

export function kindOf(
  move: JudgedMove,
  fenBefore: string,
  before: Evaluation,
  after: Evaluation,
): MistakeKind {
  const sign = move.color === 'white' ? 1 : -1;
  if (before.score.type === 'mate' && before.score.value * sign > 0) return 'missed-mate';
  if (after.score.type === 'mate' && after.score.value * sign < 0) return 'allowed-mate';
  const best = materialGain(fenBefore, before.line, move.color);
  // Count from before the move, so an exchange the move itself started is included.
  const played = materialGain(fenBefore, [move.uci, ...after.line], move.color);
  if (best - played < MATERIAL_SWING) return 'positional';
  return played <= -MATERIAL_SWING ? 'lost-material' : 'missed-material';
}

/** Starting time in seconds, or null for daily games. */
export function startingSeconds(timeControl: string): number | null {
  const match = /^(\d+)(?:\+\d+)?$/.exec(timeControl);
  return match ? Number(match[1]) : null;
}

/** Under a tenth of the starting time, but at least 5 and at most 60 seconds. */
export function inTimeTrouble(game: Game, ply: number): boolean {
  const start = startingSeconds(game.timeControl);
  // The clock you had when you started thinking is the one after your previous move.
  const clock = ply >= 2 ? game.clocks[ply - 2] : start;
  if (start === null || clock === null || clock === undefined) return false;
  return clock < Math.min(60, Math.max(5, start / 10));
}
