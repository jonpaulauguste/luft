import { positionKey } from '../book/key';
import type { PlayerId } from '../masters/players';
import type { Color } from '../types';
import index from './index.json';

export interface LessonMove {
  uci: string;
  san: string;
  note?: string;
  /**
   * How many games between strong players chose it, and how many reached the position.
   * Both are 0 once the line follows a single game.
   */
  games: number;
  of: number;
  /** The highest-rated pairing that played it. */
  example: string;
  /** What else they play here, most popular first. */
  also: [san: string, games: number][];
}

export interface LessonLine {
  id: string;
  name: string;
  /** Shows a mistake to avoid, so it isn't something to practise. */
  trap: boolean;
  /** How many of the moves are shared theory. The rest follow the model game. */
  shared: number;
  model?: ModelGame;
  moves: LessonMove[];
}

export interface ModelGame {
  /** For example "Carlsen–Caruana, 2022". */
  title: string;
  /** Where to replay it, if one of the featured players was in it. */
  player?: PlayerId;
  id?: string;
}

export interface LessonGame {
  player: PlayerId;
  id: string;
  white: string;
  black: string;
  result: 'w' | 'b' | 'd';
  year: string;
}

export interface Lesson {
  id: string;
  name: string;
  side: Color;
  tagline: string;
  white: string;
  black: string;
  structure: string;
  /** How many strong games the counts come from. */
  total: number;
  lines: LessonLine[];
  /** Featured players who choose this opening, most often first. */
  players: { id: PlayerId; name: string; games: number }[];
  games: LessonGame[];
}

/** Enough to list a lesson and find it in a game without loading it. */
export interface LessonEntry {
  id: string;
  name: string;
  side: Color;
  tagline: string;
  /** The position it's about. */
  fen: string;
  /** The main line's moves up to that position. */
  path: string[];
  /** Keys of the positions that mark the opening. */
  keys: string[];
  /** Lines you can practise. */
  lines: string[];
}

export const LESSONS = index as LessonEntry[];
const byKey = new Map(LESSONS.flatMap((lesson) => lesson.keys.map((key) => [key, lesson])));

/** Lessons whose starting position came up in the game's first moves, most specific last. */
export function lessonsIn(fens: string[]): LessonEntry[] {
  const found = fens.slice(0, 16).map((fen) => byKey.get(positionKey(fen)));
  return [...new Set(found.filter((lesson) => lesson !== undefined))];
}

/** Openings for the same side that begin with exactly these moves. */
export const openingsAfter = (moves: string[], side: Color, except: string): LessonEntry[] =>
  LESSONS.filter(
    ({ id, side: theirs, path }) =>
      id !== except &&
      theirs === side &&
      path.length >= moves.length &&
      moves.every((move, i) => move === path[i]),
  );

const loading = new Map<string, Promise<Lesson>>();

export function loadLesson(id: string): Promise<Lesson> {
  let lesson = loading.get(id);
  if (!lesson) {
    lesson = fetch(`theory/${id}.json`).then((response) => {
      if (!response.ok) throw new Error('Lesson unavailable');
      return response.json() as Promise<Lesson>;
    });
    lesson.catch(() => loading.delete(id));
    loading.set(id, lesson);
  }
  return lesson;
}
