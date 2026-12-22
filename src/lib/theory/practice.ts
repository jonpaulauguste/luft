import type { Card } from '../coach/training';
import type { Color } from '../types';
import type { LessonLine } from './lessons';

export const DEPTHS = [10, 15, 20, 25] as const;
export type Depth = (typeof DEPTHS)[number];

/** The line's first moves. One move means both sides. */
export const upTo = (line: LessonLine, depth: Depth) => line.moves.slice(0, depth * 2);

export const lineCard = (lesson: string, line: string, side: Color) =>
  `line:${lesson}/${line}/${side}`;

/** Lines due for another look come first, then new ones in order, then whatever is due soonest. */
export function nextLine(
  lines: LessonLine[],
  card: (line: LessonLine) => Card | undefined,
  now: number,
  justPlayed?: string,
): LessonLine {
  const playable = lines.filter((line) => !line.trap);
  const others = playable.filter((line) => line.id !== justPlayed);
  const pool = others.length ? others : playable;
  const byDue = (a: LessonLine, b: LessonLine) => card(a)!.due - card(b)!.due;
  const seen = pool.filter(card).sort(byDue);
  const due = seen.find((line) => card(line)!.due <= now);
  return due ?? pool.find((line) => !card(line)) ?? seen[0]!;
}

export type Answer =
  | { kind: 'right' }
  /** Fine, but it belongs to another line of the lesson. */
  | { kind: 'other-line'; name: string }
  /** Strong players often choose it, but it isn't this line. */
  | { kind: 'playable'; games: number }
  /** Past the shared theory: the engine likes it as much as the move in the game. */
  | { kind: 'sound' }
  | { kind: 'wrong' };

/** Below this share of games a move is too rare to call a normal choice. */
export const COMMON = 0.1;

export function judgeAnswer(
  lines: LessonLine[],
  line: LessonLine,
  ply: number,
  move: { uci: string; san: string },
): Answer {
  const expected = line.moves[ply]!;
  if (move.uci === expected.uci) return { kind: 'right' };
  const other = lines.find(
    (candidate) =>
      !candidate.trap &&
      candidate.moves[ply]?.uci === move.uci &&
      candidate.moves.slice(0, ply).every((played, i) => played.uci === line.moves[i]!.uci),
  );
  if (other) return { kind: 'other-line', name: other.name };
  const games = expected.also.find(([san]) => san === move.san)?.[1] ?? 0;
  return games > 0 && games / expected.of >= COMMON
    ? { kind: 'playable', games }
    : { kind: 'wrong' };
}
