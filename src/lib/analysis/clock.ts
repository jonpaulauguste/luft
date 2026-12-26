import type { Game } from '../types';
import type { GameReport, Mistake } from './insights';
import { startingSeconds } from './tags';

const increment = (timeControl: string) => Number(/\+(\d+)$/.exec(timeControl)?.[1] ?? 0);

/** The clock you had when you started thinking, in seconds. Null if chess.com gave none. */
export function clockBefore(game: Game, ply: number): number | null {
  const start = startingSeconds(game.timeControl);
  if (start === null) return null;
  return ply < 2 ? start : (game.clocks[ply - 2] ?? null);
}

/** Seconds spent on a move. Null for daily games and where a clock is missing. */
export function secondsSpent(game: Game, ply: number): number | null {
  const [before, after] = [clockBefore(game, ply), game.clocks[ply] ?? null];
  if (before === null || after === null) return null;
  return Math.max(0, before + increment(game.timeControl) - after);
}

/** As good as no thought at all: 5 seconds in a ten-minute game, never under 2 or over 15. */
export const hastyLimit = (start: number) => Math.min(15, Math.max(2, start / 120));

/** Played in an instant, with more than half the starting time still there. */
export function wasHasty(game: Game, ply: number): boolean {
  const start = startingSeconds(game.timeControl);
  const [clock, spent] = [clockBefore(game, ply), secondsSpent(game, ply)];
  if (start === null || clock === null || spent === null) return false;
  return clock > start / 2 && spent <= hastyLimit(start);
}

export interface Haste {
  /** Your mistakes and blunders where the clock is known. */
  known: number;
  /** The ones you had plenty of time for but played at once, costliest first. */
  hasty: Mistake[];
  /** Win chance they cost you per game, in points. */
  lossPerGame: number;
}

/** Mistakes that a few seconds' look might have saved. Null without enough clocks to tell. */
export function hasteOf(reports: GameReport[], enough = 5): Haste | null {
  const timed = reports.filter(({ game }) => startingSeconds(game.timeControl) !== null);
  const known = timed.flatMap(({ game, yours }) =>
    yours
      .filter(({ move }) => move.severity !== 'inaccuracy' && secondsSpent(game, move.ply) !== null)
      .map((mistake) => ({ mistake, hasty: wasHasty(game, mistake.move.ply) })),
  );
  if (known.length < enough) return null;
  const hasty = known
    .filter((entry) => entry.hasty)
    .map(({ mistake }) => mistake)
    .sort((a, b) => b.move.loss - a.move.loss);
  const loss = hasty.reduce((sum, { move }) => sum + move.loss, 0);
  return { known: known.length, hasty, lossPerGame: loss / timed.length };
}
