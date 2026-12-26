import type { Board } from 'chessops/board';
import type { Position } from 'chessops/chess';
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

type Counts = Record<keyof typeof VALUES, number>;

function count(board: Board, color: Color): Counts {
  return Object.fromEntries(
    (Object.keys(VALUES) as (keyof Counts)[]).map((role) => [
      role,
      board.pieces(color, role).size(),
    ]),
  ) as Counts;
}

export interface Exchange {
  /** Material gained, in pawns. Negative for a loss. */
  gain: number;
  /** Pieces that came off on each side. A promoted pawn's new piece counts as minus one. */
  lost: Counts;
  won: Counts;
}

/** What `color` gains and loses along a line, measured at its last quiet moment. */
export function exchangeOf(fen: string, line: string[], color: Color): Exchange {
  const position = positionFrom(fen);
  const other = color === 'white' ? 'black' : 'white';
  const start = position.board.clone();
  const base = material(start, color);
  let settled = start;
  for (const uci of line.slice(0, LINE_PLIES + 1)) {
    const move = parseUci(uci);
    if (!move || !position.isLegal(move)) break;
    const capture = 'to' in move && position.board.occupied.has(move.to);
    // Before a quiet move, no exchange is in progress, so the count can be trusted.
    if (!capture) settled = position.board.clone();
    position.play(move);
  }
  const final = position.board;
  const smaller =
    Math.abs(material(settled, color) - base) < Math.abs(material(final, color) - base);
  const end = smaller ? settled : final;
  const difference = (side: Color) => {
    const [before, after] = [count(start, side), count(end, side)];
    for (const role of Object.keys(before) as (keyof Counts)[]) before[role] -= after[role];
    return before;
  };
  return { gain: material(end, color) - base, lost: difference(color), won: difference(other) };
}

/**
 * Just the gain, for lines known to be legal, such as the engine's. It runs twice for every stored
 * mistake when Luft opens, so it counts captures as they come instead of recounting the board.
 */
export function materialGain(start: Position, line: string[], color: Color): number {
  const position = start.clone();
  let gain = 0;
  let settled = 0;
  for (const uci of line.slice(0, LINE_PLIES + 1)) {
    const move = parseUci(uci);
    if (!move || !('from' in move)) break;
    const { board, turn } = position;
    const taken = board.getRole(move.to);
    // Before a quiet move, no exchange is in progress, so the count can be trusted.
    if (!taken) settled = gain;
    const enPassant = move.to === position.epSquare && board.getRole(move.from) === 'pawn';
    let change = enPassant ? VALUES.pawn : taken ? VALUES[taken] : 0;
    if (move.promotion) change += VALUES[move.promotion] - VALUES.pawn;
    gain += turn === color ? change : -change;
    position.play(move);
  }
  return Math.abs(settled) < Math.abs(gain) ? settled : gain;
}

/** The smallest swing worth telling someone about. */
export const isMaterialSwing = (pawns: number) => pawns >= MATERIAL_SWING;

export function phaseOf({ board, fullmoves }: Position): Phase {
  const pieces = board.knight.union(board.bishop).union(board.rook).union(board.queen).size();
  if (pieces <= ENDGAME_PIECES) return 'endgame';
  return fullmoves <= OPENING_MOVES ? 'opening' : 'middlegame';
}

export function kindOf(
  move: Pick<JudgedMove, 'uci' | 'color'>,
  position: Position,
  before: Evaluation,
  after: Evaluation,
): MistakeKind {
  const sign = move.color === 'white' ? 1 : -1;
  if (before.score.type === 'mate' && before.score.value * sign > 0) return 'missed-mate';
  if (after.score.type === 'mate' && after.score.value * sign < 0) return 'allowed-mate';
  const best = materialGain(position, before.line, move.color);
  // Count from before the move, so an exchange the move itself started is included.
  const played = materialGain(position, [move.uci, ...after.line], move.color);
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
