import type { JudgedMove } from '../analysis/judge';
import type { GameReport } from '../analysis/insights';

/** One of your moves, shown before you know whether it was any good. */
export interface Moment {
  id: string;
  gameId: string;
  move: JudgedMove;
  /** The move gave away enough to be a mistake or a blunder. */
  bad: boolean;
}

/** How many moves you judge in a round. */
export const STOP_ROUND = 10;
/** With fewer than this there's no telling a habit from luck. */
const SMALLEST_ROUND = 4;
/** Moves that lose less than this are fine beyond doubt. The ones in between aren't shown. */
const FINE = 2;
/** The first moves of a game are known by heart, so there's nothing to judge. */
const FIRST_PLY = 12;

/** Takes one out of a list that isn't empty. */
const pickFrom = <T>(items: T[], random: () => number): T =>
  items.splice(Math.floor(random() * items.length), 1)[0]!;

/** Won or lost beyond doubt, where any sensible move is as good as the next. */
const decided = ({ before }: JudgedMove) => before < 15 || before > 85;

/**
 * Your own good and bad moves, mixed. Each one is as likely to be bad as good, so counting how many
 * of either have come up gives little away. Empty if there's too little to choose from.
 */
export function momentsToJudge(
  reports: GameReport[],
  seen: ReadonlySet<string>,
  size = STOP_ROUND,
  random: () => number = Math.random,
): Moment[] {
  const bad = reports.flatMap(({ yours }) =>
    yours
      .filter(({ id, move }) => move.severity !== 'inaccuracy' && !seen.has(id))
      .map(({ id, gameId, move }): Moment => ({ id, gameId, move, bad: true })),
  );
  const good: Moment[] = [];
  const games = [...reports];
  // One from each game, picked at random, so that long games don't fill the round.
  while (good.length < size && games.length > 0) {
    const { game, moves } = pickFrom(games, random);
    const fine = moves.filter(
      (move) =>
        move.color === game.color &&
        move.ply >= FIRST_PLY &&
        move.loss < FINE &&
        !decided(move) &&
        !seen.has(`${game.id}:${move.ply}`),
    );
    if (fine.length === 0) continue;
    const move = pickFrom(fine, random);
    good.push({ id: `${game.id}:${move.ply}`, gameId: game.id, move, bad: false });
  }
  const total = Math.min(size, 2 * Math.min(bad.length, good.length));
  if (total < SMALLEST_ROUND) return [];
  const tossed = Array.from({ length: total }, random).filter((toss) => toss < 0.5).length;
  const wanted = Math.min(bad.length, Math.max(total - good.length, tossed));
  const pool = [
    ...Array.from({ length: wanted }, () => pickFrom(bad, random)),
    ...good.slice(0, total - wanted),
  ];
  return Array.from({ length: total }, () => pickFrom(pool, random));
}

export interface Judged {
  bad: boolean;
  stopped: boolean;
}

export interface Tally {
  bad: number;
  caught: number;
  good: number;
  /** Good moves you held back. */
  doubted: number;
}

export const tally = (judged: Judged[]): Tally => ({
  bad: judged.filter(({ bad }) => bad).length,
  caught: judged.filter(({ bad, stopped }) => bad && stopped).length,
  good: judged.filter(({ bad }) => !bad).length,
  doubted: judged.filter(({ bad, stopped }) => !bad && stopped).length,
});

/** What your answers say about how you check your moves. */
export function habitOf({ bad, caught, good, doubted }: Tally): string {
  const missed = bad > 0 ? (bad - caught) / bad : 0;
  const nervous = good > 0 ? doubted / good : 0;
  if (missed === 0 && nervous === 0)
    return 'You told every move apart. Keep that look in your games.';
  if (missed > 0.4 && nervous > 0.4) {
    return 'Good and bad moves look alike to you here. Before each answer, name the other side’s best check, capture and threat.';
  }
  if (missed >= nervous) {
    return 'You let too much through. Before you play a move, look for the other side’s checks, captures and threats after it.';
  }
  return 'You see danger where there is none. If you can’t name what goes wrong, trust the move.';
}
