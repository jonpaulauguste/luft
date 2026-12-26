import type { Color, Evaluation, Score } from '../types';
import type { PlayedMove } from './position';

export type Severity = 'inaccuracy' | 'mistake' | 'blunder';

/** Percentage points of win chance a move must give away. */
export const THRESHOLDS: Record<Severity, number> = { inaccuracy: 5, mistake: 10, blunder: 15 };

/**
 * The chance, from 0 to 100, that `color` goes on to win, counting a draw as half.
 * Lichess fitted this curve to real games: https://lichess.org/page/accuracy
 */
export function winChance(score: Score, color: Color): number {
  const white =
    score.type === 'mate'
      ? score.value > 0
        ? 100
        : 0
      : 100 / (1 + Math.exp(-0.00368208 * score.value));
  return color === 'white' ? white : 100 - white;
}

export interface JudgedMove extends PlayedMove {
  /** Index of the position the move was played from. */
  ply: number;
  /** The mover's win chance before and after. */
  before: number;
  after: number;
  /** Win chance given away. Never negative. */
  loss: number;
  severity: Severity | null;
}

export function severityOf(loss: number): Severity | null {
  if (loss >= THRESHOLDS.blunder) return 'blunder';
  if (loss >= THRESHOLDS.mistake) return 'mistake';
  if (loss >= THRESHOLDS.inaccuracy) return 'inaccuracy';
  return null;
}

/** What a move gave away, going by the positions before and after it. */
export function judge(uci: string, color: Color, from: Evaluation, to: Evaluation) {
  const before = winChance(from.score, color);
  const after = winChance(to.score, color);
  // Playing the engine's own choice can't be a mistake. Any gap is search noise.
  const loss = from.line[0] === uci ? 0 : Math.max(0, before - after);
  return { before, after, loss, severity: severityOf(loss) };
}

export const judgeMoves = (moves: PlayedMove[], positions: Evaluation[]): JudgedMove[] =>
  moves.map((move, ply) => ({
    ...move,
    ply,
    ...judge(move.uci, move.color, positions[ply]!, positions[ply + 1]!),
  }));
