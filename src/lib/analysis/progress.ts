import type { Game, TimeClass } from '../types';
import { openingFamily, summarizeOpenings, TIME_CLASSES, type GameReport } from './insights';

export type Span = 'week' | 'month';

export interface Point {
  /** When the week or month begins, in Unix milliseconds. */
  start: number;
  value: number;
  games: number;
}

/** Below this many games, one lucky or unlucky day decides the result. */
export const FEW_GAMES = 5;
/** Beyond this, weeks are too many to read. */
const WEEKS = 26;
const WEEK_MS = 7 * 86_400_000;
const POINTS = { win: 100, draw: 50, loss: 0 };

/** The start of the week, which is a Monday, or of the month. In local time. */
export function startOf(unixSeconds: number, span: Span): number {
  const date = new Date(unixSeconds * 1000);
  const day = span === 'month' ? 1 : date.getDate() - ((date.getDay() + 6) % 7);
  return new Date(date.getFullYear(), date.getMonth(), day).getTime();
}

/** Weeks for as long as they fit, then months. */
export function spanFor(games: Game[]): Span {
  const times = games.map((game) => game.endTime * 1000);
  const range =
    times.reduce((a, b) => Math.max(a, b), 0) - times.reduce((a, b) => Math.min(a, b), Infinity);
  return range > WEEKS * WEEK_MS ? 'month' : 'week';
}

function group<T>(
  items: T[],
  span: Span,
  timeOf: (item: T) => number,
  valueOf: (items: T[]) => number,
): Point[] {
  return [...Map.groupBy(items, (item) => startOf(timeOf(item), span))]
    .map(([start, members]) => ({ start, value: valueOf(members), games: members.length }))
    .sort((a, b) => a.start - b.start);
}

const averageOf = (valueOf: (report: GameReport) => number) => (reports: GameReport[]) =>
  reports.reduce((sum, report) => sum + valueOf(report), 0) / reports.length;
const ended = ({ game }: GameReport) => game.endTime;

/** Your rating after the last game of each period, for each speed you've played. */
export function ratings(games: Game[], span: Span): { speed: TimeClass; points: Point[] }[] {
  return TIME_CLASSES.map((speed) => ({
    speed,
    points: group(
      games.filter((game) => game.timeClass === speed),
      span,
      (game) => game.endTime,
      (members) => members.reduce((a, b) => (b.endTime > a.endTime ? b : a)).rating,
    ),
  })).filter(({ points }) => points.length > 0);
}

/** Win chance given away per game, and how many mistakes and blunders you made. */
export const givenAway = (reports: GameReport[], span: Span) => ({
  loss: group(
    reports,
    span,
    ended,
    averageOf(({ yours }) => yours.reduce((sum, { move }) => sum + move.loss, 0)),
  ),
  mistakes: group(
    reports,
    span,
    ended,
    averageOf(({ yours }) => yours.filter(({ move }) => move.severity !== 'inaccuracy').length),
  ),
});

export interface OpeningProgress {
  /** For example "white Italian Game". */
  id: string;
  name: string;
  color: 'white' | 'black';
  games: number;
}

/** The openings you've played enough to follow, most played first. */
export const openingsToFollow = (reports: GameReport[]): OpeningProgress[] =>
  summarizeOpenings(reports)
    .filter(({ games }) => games >= FEW_GAMES)
    .map(({ name, color, games }) => ({ id: `${color} ${name}`, name, color, games }));

/** How one opening went: the points you scored, and your win chance after move 10. */
export function openingProgress(reports: GameReport[], id: string, span: Span) {
  const mine = reports.filter(({ game }) => `${game.color} ${openingFamily(game.opening)}` === id);
  return {
    score: group(
      mine,
      span,
      ended,
      averageOf(({ game }) => POINTS[game.result]),
    ),
    after: group(
      mine,
      span,
      ended,
      averageOf(({ afterOpening }) => afterOpening),
    ),
  };
}
