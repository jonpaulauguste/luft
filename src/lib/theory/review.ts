import type { GameReport } from '../analysis/insights';
import { positionKey } from '../book/key';
import type { Card } from '../coach/training';
import type { Color } from '../types';
import { LESSONS, type Lesson, type LessonLine } from './lessons';
import { COMMON, lineCard } from './practice';
import { choiceId } from './repertoire';
import { gamesByLesson, taughtIn, yourRecord, type Taught } from './yours';

/** An opening to review, with the colour you play it with. */
export interface Subject {
  lesson: string;
  side: Color;
}

/** Your repertoire, or without one the openings you play and practise, most played first. */
export function subjectsFor(
  repertoire: string[],
  reports: GameReport[],
  cards: Map<string, Card>,
): Subject[] {
  const known = new Set(LESSONS.map((lesson) => lesson.id));
  const read = (id: string): Subject => {
    const [lesson, side] = id.split('/') as [string, Color];
    return { lesson, side };
  };
  const ofLessons = (ids: Iterable<string>) =>
    [...new Set(ids)].map(read).filter(({ lesson }) => known.has(lesson));
  if (repertoire.length > 0) return ofLessons(repertoire);
  const played = (['white', 'black'] as const).flatMap((side) =>
    [...gamesByLesson(reports.filter(({ game }) => game.color === side))].map(
      ([lesson, games]) => ({ id: choiceId(lesson, side), games: games.length }),
    ),
  );
  const practised = [...cards.keys()]
    .map((id) => /^line:([^/]+)\/[^/]+\/(white|black)$/.exec(id))
    .filter((found) => found !== null)
    .map((found) => `${found[1]}/${found[2]}`);
  return ofLessons([...played.sort((a, b) => b.games - a.games).map(({ id }) => id), ...practised]);
}

/** A position from your own games where you didn't know the lesson's move. */
export interface WeakSpot {
  id: string;
  fen: string;
  side: Color;
  /** Every move the lesson teaches here, its main one first. */
  answers: Taught[];
  /** What you played instead, most often first. */
  played: { san: string; games: number }[];
  games: { id: string; ply: number }[];
  /** Average win chance given away. */
  loss: number;
}

/** Where you left the lesson, most often first. Moves that strong players often choose are fine. */
export function weakSpots(lesson: Lesson, reports: GameReport[], side: Color): WeakSpot[] {
  const taught = taughtIn(lesson);
  const mine = reports.filter(({ game }) => game.color === side);
  const wrong = yourRecord(lesson, mine).departures.filter(({ played, taught: { line, ply } }) => {
    const { also, of } = line.moves[ply]!;
    return (also.find(([san]) => san === played)?.[1] ?? 0) < COMMON * of;
  });
  return [...Map.groupBy(wrong, ({ fen }) => positionKey(fen))]
    .map(([key, departures]): WeakSpot => {
      const games = departures.flatMap((departure) => departure.games);
      return {
        id: `spot:${key}`,
        fen: departures[0]!.fen,
        side,
        answers: [...taught.get(key)!.values()],
        played: departures.map((departure) => ({
          san: departure.played,
          games: departure.games.length,
        })),
        games,
        loss:
          departures.reduce((sum, { loss, games }) => sum + loss * games.length, 0) / games.length,
      };
    })
    .sort((a, b) => b.games.length - a.games.length || b.loss - a.loss);
}

export type ReviewItem = { lesson: Lesson } & (
  { kind: 'line'; line: LessonLine; side: Color } | { kind: 'spot'; spot: WeakSpot }
);

/** Enough to be worth it, short enough to do every day. */
const SPOTS = 5;

/** Lines that are due, then weak spots, then one line you haven't tried. */
export function planReview(
  subjects: { lesson: Lesson; side: Color }[],
  reports: GameReport[],
  cards: Map<string, Card>,
  now: number,
): ReviewItem[] {
  const byLesson = gamesByLesson(reports);
  const lines = subjects.flatMap(({ lesson, side }) =>
    lesson.lines
      .filter((line) => !line.trap)
      .map((line) => ({
        item: { kind: 'line', lesson, line, side } as const,
        card: cards.get(lineCard(lesson.id, line.id, side)),
      })),
  );
  const spots = new Map(
    subjects.flatMap(({ lesson, side }) =>
      weakSpots(lesson, byLesson.get(lesson.id) ?? [], side).map((spot) => [
        spot.id,
        { item: { kind: 'spot', lesson, spot } as const, card: cards.get(spot.id) },
      ]),
    ),
  );
  const due = <T extends { card?: Card }>(entries: T[]) =>
    entries.filter(({ card }) => card && card.due <= now).sort((a, b) => a.card!.due - b.card!.due);
  const seen = [...spots.values()];
  const fresh = seen
    .filter(({ card }) => !card)
    .sort((a, b) => b.item.spot.games.length - a.item.spot.games.length);
  return [
    ...due(lines),
    ...[...due(seen), ...fresh].slice(0, SPOTS),
    ...lines.filter(({ card }) => !card).slice(0, 1),
  ].map(({ item }) => item);
}
