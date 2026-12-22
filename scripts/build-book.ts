// Builds the opening book for free practice: what strong players choose, and what openings are called.
// Run `npm run games` first. Names come from github.com/lichess-org/chess-openings (public domain).
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { positionKey } from '../src/lib/book/key.ts';
import type { BookFile } from '../src/lib/book/book.ts';
import { gamesIn, loadPositions } from './positions.ts';

const NAMES = new URL('../.cache/names/', import.meta.url);
const SOURCE = 'https://raw.githubusercontent.com/lichess-org/chess-openings/master/';
const OUT = new URL('../public/book.json', import.meta.url);
/** A position needs this many games before its moves count as theory. */
const MIN_GAMES = 25;
/** Rarer moves are one-offs, not answers to learn from. */
const MIN_SHARE = 0.04;

async function readNames(): Promise<Record<string, string>> {
  await mkdir(NAMES, { recursive: true });
  const names: Record<string, string> = {};
  for (const volume of ['a', 'b', 'c', 'd', 'e']) {
    const path = new URL(`${volume}.tsv`, NAMES);
    if (!existsSync(path)) {
      const response = await fetch(`${SOURCE}${volume}.tsv`);
      if (!response.ok) throw new Error(`Couldn't download ${volume}.tsv`);
      await writeFile(path, await response.text());
    }
    for (const row of (await readFile(path, 'utf8')).trim().split('\n').slice(1)) {
      const [, name, pgn] = row.split('\t') as [string, string, string];
      const position = Chess.default();
      for (const san of pgn.split(/\s+/).filter((word) => !/^\d+\.$/.test(word))) {
        const move = parseSan(position, san);
        if (!move) throw new Error(`${name}: ${san} can't be played`);
        position.play(move);
      }
      // The lessons use British spelling.
      names[positionKey(makeFen(position.toSetup()))] = name.replace(/\bDefense\b/g, 'Defence');
    }
  }
  return names;
}

const { games, positions } = await loadPositions();
const moves: BookFile['moves'] = {};
for (const [key, options] of positions) {
  const counts = Object.entries(options).map(([uci, stats]) => [uci, gamesIn(stats)] as const);
  const total = counts.reduce((sum, [, count]) => sum + count, 0);
  if (total < MIN_GAMES) continue;
  moves[key] = counts
    .filter(([, count]) => count / total >= MIN_SHARE)
    .sort((a, b) => b[1] - a[1])
    .map(([uci, count]) => `${uci} ${count}`)
    .join(' ');
}
const book: BookFile = { games, moves, names: await readNames() };
await writeFile(OUT, JSON.stringify(book));
console.log(`${Object.keys(moves).length} positions, ${Object.keys(book.names).length} names`);
