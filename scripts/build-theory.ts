// Turns theory/*.md into the lessons the app loads, adding what strong players do.
// Run `npm run games` first, which downloads the archive.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { moveToSan, replay } from '../src/lib/analysis/position.ts';
import { positionKey } from '../src/lib/book/key.ts';
import { unpackMoves } from '../src/lib/masters/codec.ts';
import type { MasterFile, MasterRow } from '../src/lib/masters/games.ts';
import { PLAYERS, type PlayerId } from '../src/lib/masters/players.ts';
import type {
  Lesson,
  LessonEntry,
  LessonGame,
  LessonMove,
  LessonLine,
} from '../src/lib/theory/lessons.ts';
import { moveKey, readLessons, type SourceLesson, type SourceMove } from './lesson-source.ts';
import { gamesIn, loadPositions, popular } from './positions.ts';

const OUT = new URL('../public/theory/', import.meta.url);
const INDEX = new URL('../src/lib/theory/index.json', import.meta.url);
/** Every taught move must have been played at least this often. Traps are exempt. */
const MIN_GAMES = 5;
const GAMES_SHOWN = 8;
const PER_PLAYER = 2;

const { games: total, positions } = await loadPositions();
const lessons = await readLessons();

interface Candidate {
  player: PlayerId;
  row: MasterRow;
  keys: string[];
  side: 'white' | 'black';
}
const played: Candidate[] = [];
for (const { id } of PLAYERS) {
  const path = new URL(`../public/masters/${id}.json`, import.meta.url);
  const file = JSON.parse(await readFile(path, 'utf8')) as MasterFile;
  for (const row of file.games) {
    const { fens } = replay(unpackMoves(row[11]).slice(0, 40))!;
    const side = row[1] === file.name ? 'white' : 'black';
    played.push({ player: id, row, keys: fens.map(positionKey), side });
  }
}

function bakeMove(lesson: SourceLesson, line: LessonLine, move: SourceMove): LessonMove {
  const options = popular(positions, move.fenBefore);
  const of = options.reduce((sum, [, stats]) => sum + gamesIn(stats), 0);
  const stats = options.find(([uci]) => uci === move.uci)?.[1];
  const games = stats ? gamesIn(stats) : 0;
  if (!line.trap && games < MIN_GAMES) {
    throw new Error(`${lesson.id}, ${line.name}: ${move.san} was only played ${games} times`);
  }
  const note = lesson.notes.get(moveKey(move));
  return {
    uci: move.uci,
    san: move.san,
    ...(note && { note }),
    games,
    of,
    example: stats?.[4] ?? '',
    also: options
      .filter(([uci, other]) => uci !== move.uci && gamesIn(other) / of >= 0.05)
      .slice(0, 4)
      .map(([uci, other]) => [moveToSan(move.fenBefore, uci)!, gamesIn(other)]),
  };
}

function pickGames(lesson: SourceLesson, startKeys: string[]): LessonGame[] {
  const taught = new Set(
    lesson.lines
      .filter((line) => !line.trap)
      .flatMap((line) => line.moves.map((move) => positionKey(move.fen))),
  );
  const ranked = played
    .filter(({ keys }) => startKeys.some((key) => keys.includes(key)))
    .map((game) => {
      const followed = game.keys.filter((key) => taught.has(key)).length;
      const [, , , whiteElo, blackElo, result] = game.row;
      // Games that follow the lesson far, between the best players, with a winner.
      const worth =
        Math.min(followed, 24) * 12 + (whiteElo + blackElo) / 2 + (result === 'd' ? 0 : 60);
      return { game, worth };
    })
    .sort((a, b) => b.worth - a.worth);
  const chosen: LessonGame[] = [];
  const seen = new Set<string>();
  const perPlayer = new Map<PlayerId, number>();
  for (const { game } of ranked) {
    const [id, white, black, , , result, date] = game.row;
    const count = perPlayer.get(game.player) ?? 0;
    if (seen.has(id) || count >= PER_PLAYER) continue;
    seen.add(id);
    perPlayer.set(game.player, count + 1);
    chosen.push({ player: game.player, id, white, black, result, year: date.slice(0, 4) });
    if (chosen.length === GAMES_SHOWN) break;
  }
  return chosen;
}

await mkdir(OUT, { recursive: true });
const index: LessonEntry[] = [];
for (const lesson of lessons) {
  const startKeys = lesson.starts.map(positionKey);
  const lines = lesson.lines.map((source): LessonLine => {
    const line = { id: source.id, name: source.name, trap: source.trap, moves: [] };
    return { ...line, moves: source.moves.map((move) => bakeMove(lesson, line, move)) };
  });
  const players = PLAYERS.map(({ id, name }) => ({
    id,
    name,
    games: played.filter(
      (game) =>
        game.player === id &&
        game.side === lesson.side &&
        startKeys.some((key) => game.keys.includes(key)),
    ).length,
  }))
    .filter((player) => player.games > 0)
    .sort((a, b) => b.games - a.games)
    .slice(0, 5);
  const { id, name, side, tagline, white, black, structure } = lesson;
  const baked: Lesson = {
    ...{ id, name, side, tagline, white, black, structure, total, lines, players },
    games: pickGames(lesson, startKeys),
  };
  const json = JSON.stringify(baked);
  await writeFile(new URL(`${id}.json`, OUT), json);
  index.push({
    ...{ id, name, side, tagline, fen: lesson.starts[0]!, keys: startKeys },
    lines: lines.filter((line) => !line.trap).map((line) => line.id),
  });
  const depth = Math.max(...lines.map((line) => Math.ceil(line.moves.length / 2)));
  console.log(
    `${name}: ${lines.length} lines, up to ${depth} moves, ${lesson.notes.size} notes, ` +
      `${baked.games.length} games, ${Math.round(json.length / 1024)} KB`,
  );
}
await writeFile(INDEX, `${JSON.stringify(index, null, 2)}\n`);
