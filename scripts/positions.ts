// Counts what strong players chose in every position of their first 20 moves.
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
const MAX_PLIES = 40;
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

async function count() {
  const positions: Positions = new Map();
  const seen = new Set<string>();
  for (const file of (await readdir(GAMES)).sort()) {
    const games = JSON.parse(await readFile(new URL(file, GAMES), 'utf8')) as FullGame[];
    for (const game of games) {
      if (!isMasterGame(game)) continue;
      const moves = game.moves.split(' ').slice(0, MAX_PLIES);
      // The same game is sometimes broadcast twice.
      const id = `${surname(game.white)}|${surname(game.black)}|${moves.join('')}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const position = Chess.default();
      for (const text of moves) {
        const move = parseUci(text)!;
        const uci = standardUci(position, move);
        const key = positionKey(makeFen(position.toSetup()));
        let options = positions.get(key);
        if (!options) positions.set(key, (options = {}));
        const stats = (options[uci] ??= [0, 0, 0, 0, '']);
        stats[RESULT[game.result]]++;
        if (game.elo > stats[3]) {
          stats[3] = game.elo;
          stats[4] = `${surname(game.white)}–${surname(game.black)}, ${game.year ?? file.slice(0, 4)}`;
        }
        position.play(move);
      }
    }
  }
  const total = (options: Record<string, Stats>) =>
    Object.values(options).reduce((sum, [w, d, b]) => sum + w + d + b, 0);
  return {
    games: seen.size,
    positions: [...positions].filter(([, options]) => total(options) >= MIN_GAMES),
  };
}

export const gamesIn = ([w, d, b]: Stats) => w + d + b;
/** A position's moves, most played first. */
export const popular = (positions: Positions, fen: string) =>
  Object.entries(positions.get(positionKey(fen)) ?? {}).sort(
    (a, b) => gamesIn(b[1]) - gamesIn(a[1]),
  );
