import type { Card } from '../coach/training';
import type { Color } from '../types';
import type { LessonLine, LessonMove } from './lessons';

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

/** Below this share of games a move is too rare to call a normal choice. */
export const COMMON = 0.1;

/** How many strong players chose this move over the lesson's, if it's a normal choice. */
export function chosenInstead(move: Partial<LessonMove>, san: string): number {
  const games = move.also?.find(([other]) => other === san)?.[1] ?? 0;
  return move.of && games / move.of >= COMMON ? games : 0;
}
