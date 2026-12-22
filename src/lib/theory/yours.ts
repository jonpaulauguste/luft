import type { GameReport } from '../analysis/insights';
import { replay } from '../analysis/position';
import { positionKey } from '../book/key';
import { lessonsIn, type Lesson, type LessonLine } from './lessons';

const POINTS = { win: 100, draw: 50, loss: 0 };

export interface Record {
  games: number;
  /** Points scored out of 100, counting a draw as half. */
  score: number;
}

const recordOf = (reports: GameReport[]): Record => ({
  games: reports.length,
  score:
    reports.reduce((sum, report) => sum + POINTS[report.game.result], 0) /
    Math.max(1, reports.length),
});

/** Your games by the lesson they belong to. A game can belong to a broad and a narrow one. */
export function gamesByLesson(reports: GameReport[]): Map<string, GameReport[]> {
  const found = new Map<string, GameReport[]>();
  for (const report of reports) {
    for (const { id } of lessonsIn(report.replay.fens)) {
      const games = found.get(id);
      if (games) games.push(report);
      else found.set(id, [report]);
    }
  }
  return found;
}

/** A move from a lesson, and where to find it. */
export interface Taught {
  san: string;
  uci: string;
  line: LessonLine;
  ply: number;
}

export interface Departure {
  fen: string;
  played: string;
  playedUci: string;
  /** What the lesson plays here. */
  taught: Taught;
  games: { id: string; ply: number }[];
  /** Average win chance the move gave away. */
  loss: number;
}

export interface YourRecord {
  white: Record;
  black: Record;
  /** Where you left the lesson before your opponent did, most often first. */
  departures: Departure[];
}

/** Every move a lesson teaches, by position and then by move. */
export function taughtIn(lesson: Lesson): Map<string, Map<string, Taught>> {
  const known = new Map<string, Map<string, Taught>>();
  for (const line of lesson.lines) {
    if (line.trap) continue;
    // Past the shared theory there's only one game, and leaving that isn't leaving the lesson.
    const moves = line.moves.slice(0, line.shared);
    const { fens } = replay(moves.map((move) => move.uci))!;
    moves.forEach(({ san, uci }, ply) => {
      const key = positionKey(fens[ply]!);
      const options = known.get(key) ?? new Map<string, Taught>();
      if (!options.has(uci)) options.set(uci, { san, uci, line, ply });
      known.set(key, options);
    });
  }
  return known;
}

export function yourRecord(lesson: Lesson, reports: GameReport[]): YourRecord {
  const known = taughtIn(lesson);
  const found = new Map<string, Departure>();
  for (const { game, replay: played, moves } of reports) {
    let inside = false;
    for (const move of moves) {
      const fen = played.fens[move.ply]!;
      const key = positionKey(fen);
      const options = known.get(key);
      if (!options) {
        // Another move order may still lead into the lesson.
        if (inside) break;
        continue;
      }
      if (options.has(move.uci)) {
        inside = true;
        continue;
      }
      // Before the opening is on the board, a different move is just another opening.
      if (!inside || move.ply < 2 || move.color !== game.color) break;
      const id = `${key} ${move.uci}`;
      const taught = options.values().next().value!;
      const spot = found.get(id) ?? {
        ...{ fen, played: move.san, playedUci: move.uci, taught },
        games: [],
        loss: 0,
      };
      spot.loss = (spot.loss * spot.games.length + move.loss) / (spot.games.length + 1);
      spot.games.push({ id: game.id, ply: move.ply });
      found.set(id, spot);
      break;
    }
  }
  return {
    white: recordOf(reports.filter(({ game }) => game.color === 'white')),
    black: recordOf(reports.filter(({ game }) => game.color === 'black')),
    departures: [...found.values()].sort(
      (a, b) => b.games.length - a.games.length || b.loss - a.loss,
    ),
  };
}
