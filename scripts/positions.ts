// Counts what strong players chose in every position of their first 25 moves.
import { existsSync } from 'node:fs';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { standardUci } from '../src/lib/analysis/position.ts';
import { positionKey } from '../src/lib/book/key.ts';
import { isMasterGame, surname, type FullGame } from './book-filter.ts';

const GAMES = new URL('../.cache/games/', import.meta.url);
const CACHE = new URL('../.cache/positions.json', import.meta.url);
const MAX_PLIES = 50;
const MIN_GAMES = 3;
const RESULT = { w: 0, d: 1, b: 2 } as const;

/** Wins, draws and losses for White, then the average rating and names of the best pairing. */
export type Stats = [w: number, d: number, b: number, elo: number, example: string];
export type Positions = Map<string, Record<string, Stats>>;

export async function loadPositions(): Promise<{ games: number; positions: Positions }> {
  if (!existsSync(CACHE)) await writeFile(CACHE, JSON.stringify(await count()));
  const { games, positions } = JSON.parse(await readFile(CACHE, 'utf8')) as {
    games: number;
    positions: [string, Record<string, Stats>][];
  };
  return { games, positions: new Map(positions) };
}

/** The same whichever way round a name is written. */
const wordsOf = (name: string) =>
  (
    name
      .replace(/\(.*\)/, '')
      .toLowerCase()
      .match(/\p{L}+/gu) ?? []
  )
    .sort()
    .join(' ');

/**
 * "Firouzja Alireza" doesn't say which part is the family name, "Firouzja, Alireza" does. So
 * what is learned from the second kind settles the first, by player id or by the words used.
 */
async function familyNames() {
  const votes = new Map<string, Map<string, number>>();
  for (const file of await readdir(GAMES)) {
    const games = JSON.parse(await readFile(new URL(file, GAMES), 'utf8')) as FullGame[];
    for (const { white, whiteId, black, blackId } of games) {
      for (const [name, id] of [
        [white, whiteId],
        [black, blackId],
      ] as const) {
        if (!name.includes(',')) continue;
        const family = surname(name);
        for (const key of [wordsOf(name), ...(id ? [String(id)] : [])]) {
          const counts = votes.get(key) ?? new Map<string, number>();
          counts.set(family, (counts.get(family) ?? 0) + 1);
          votes.set(key, counts);
        }
      }
    }
  }
  const known = new Map(
    [...votes].map(([key, counts]) => [key, [...counts].sort((a, b) => b[1] - a[1])[0]![0]]),
  );
  return (name: string, id: number | null) =>
    known.get(String(id)) ?? known.get(wordsOf(name)) ?? surname(name);
}

/** Every strong game once, with its moves. */
export async function* strongGames() {
  const seen = new Set<string>();
  const familyOf = await familyNames();
  for (const file of (await readdir(GAMES)).sort()) {
    const games = JSON.parse(await readFile(new URL(file, GAMES), 'utf8')) as FullGame[];
    for (const game of games) {
      if (!isMasterGame(game)) continue;
      const moves = game.moves.split(' ');
      // The same game is sometimes broadcast twice.
      const id = `${surname(game.white)}|${surname(game.black)}|${moves.slice(0, 40).join('')}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const white = familyOf(game.white, game.whiteId);
      const black = familyOf(game.black, game.blackId);
      const title = `${white}–${black}, ${game.year ?? file.slice(0, 4)}`;
      yield { game, moves, title };
    }
  }
}

async function count() {
  const positions: Positions = new Map();
  let counted = 0;
  for await (const { game, moves, title } of strongGames()) {
    counted++;
    const position = Chess.default();
    for (const text of moves.slice(0, MAX_PLIES)) {
      const move = parseUci(text)!;
      const uci = standardUci(position, move);
      const key = positionKey(makeFen(position.toSetup()));
      let options = positions.get(key);
      if (!options) positions.set(key, (options = {}));
      const stats = (options[uci] ??= [0, 0, 0, 0, '']);
      stats[RESULT[game.result]]++;
      if (game.elo > stats[3]) {
        stats[3] = game.elo;
        stats[4] = title;
      }
      position.play(move);
    }
  }
  const total = (options: Record<string, Stats>) =>
    Object.values(options).reduce((sum, [w, d, b]) => sum + w + d + b, 0);
  return {
    games: counted,
    positions: [...positions].filter(([, options]) => total(options) >= MIN_GAMES),
  };
}

export const gamesIn = ([w, d, b]: Stats) => w + d + b;
/** A position's moves, most played first. */
export const popular = (positions: Positions, fen: string) =>
  Object.entries(positions.get(positionKey(fen)) ?? {}).sort(
    (a, b) => gamesIn(b[1]) - gamesIn(a[1]),
  );
