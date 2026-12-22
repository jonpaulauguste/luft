import { replay } from '../analysis/position';
import { positionKey } from '../book/key';
import type { Color } from '../types';
import {
  lessonsIn,
  loadLesson,
  openingsAfter,
  type Lesson,
  type LessonLine,
  type LessonMove,
} from './lessons';

/** A move on the practice board. Only moves from a lesson come with notes and counts. */
export type Step = Pick<LessonMove, 'uci' | 'san'> & Partial<LessonMove>;

/** Theory that goes on from a position, however it was reached. */
export interface Course {
  lesson: Lesson;
  line: LessonLine;
  /** The moves so far, then the rest of the line. */
  moves: Step[];
}

const keys = new WeakMap<LessonLine, string[]>();
function keysOf(line: LessonLine): string[] {
  let known = keys.get(line);
  if (!known) {
    known = replay(line.moves.map((move) => move.uci))!.fens.map(positionKey);
    keys.set(line, known);
  }
  return known;
}

function inLesson(lesson: Lesson, played: Step[], key: string): Course | null {
  for (const line of lesson.lines) {
    const reached = line.trap ? -1 : keysOf(line).indexOf(key);
    if (reached > 0 && reached < line.moves.length) {
      return { lesson, line, moves: [...played, ...line.moves.slice(reached)] };
    }
  }
  return null;
}

/** Looks for the position in this lesson first, then in other openings for the same side. */
export async function findTheory(
  here: Lesson,
  played: Step[],
  side: Color,
  load: (id: string) => Promise<Lesson> = loadLesson,
): Promise<Course | null> {
  const ucis = played.map((move) => move.uci);
  const fen = replay(ucis)!.fens.at(-1)!;
  const key = positionKey(fen);
  const near = inLesson(here, played, key);
  if (near) return near;
  const others = [
    ...openingsAfter(ucis, side),
    ...lessonsIn([fen]).filter((lesson) => lesson.side === side),
  ];
  for (const id of new Set(others.map((lesson) => lesson.id))) {
    if (id === here.id) continue;
    // Practice goes on without a lesson that won't load.
    const lesson = await load(id).catch(() => null);
    const found = lesson && inLesson(lesson, played, key);
    if (found) return found;
  }
  return null;
}
