// Builds public/book/masters.json from Lichess's archive of broadcast tournament games.
//
//   npm run book            downloads about 1 GB the first time, then reuses .cache/book
//
// Source: https://database.lichess.org/#broadcasts (CC BY-SA 4.0)
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { standardUci } from '../src/lib/analysis/position.ts';
import { positionKey } from '../src/lib/book/key.ts';

interface SourceGame {
  white: string;
  black: string;
  elo: number;
  year: number | null;
  result: 'w' | 'd' | 'b';
  moves: string;
}

const LIST = 'https://database.lichess.org/broadcast/list.txt';
const CACHE = new URL('../.cache/book/', import.meta.url);
const OUT = new URL('../public/book/', import.meta.url);
/** Positions and moves seen less often than this are dropped. */
const MIN_POSITION_GAMES = 5;
const MIN_MOVE_GAMES = 2;

const cacheFile = (url: string) => new URL(`${/\d{4}-\d{2}/.exec(url)![0]}.json`, CACHE);

async function extract(urls: string[]) {
  const pending = urls.filter((url) => !existsSync(cacheFile(url)));
  // One download at a time to be polite to Lichess. Parsing runs alongside.
  let download = Promise.resolve();
  const next = () => {
    const url = pending.shift();
    if (!url) return null;
    const bytes = download.then(async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
      return response.arrayBuffer();
    });
    download = bytes.then(() => undefined);
    return { url, bytes };
  };
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 2) }, async () => {
      const worker = new Worker(new URL('book-worker.mjs', import.meta.url));
      for (let job = next(); job; job = next()) {
        const bytes = await job.bytes;
        const { total, games } = await new Promise<{ total: number; games: SourceGame[] }>(
          (resolve, reject) => {
            worker.once('message', resolve).once('error', reject);
            worker.postMessage(bytes, [bytes]);
          },
        );
        await writeFile(cacheFile(job.url), JSON.stringify({ total, games }));
        console.log(`${/\d{4}-\d{2}/.exec(job.url)![0]}: kept ${games.length} of ${total}`);
      }
      await worker.terminate();
    }),
  );
}

interface MoveStats {
  w: number;
  d: number;
  b: number;
  best: SourceGame;
}

async function aggregate() {
  const positions = new Map<string, Map<string, MoveStats>>();
  const seen = new Set<string>();
  let scanned = 0;
  const years: number[] = [];
  for (const file of (await readdir(CACHE)).sort()) {
    const { total, games } = JSON.parse(await readFile(new URL(file, CACHE), 'utf8')) as {
      total: number;
      games: SourceGame[];
    };
    scanned += total;
    for (const game of games) {
      // The same game is sometimes broadcast twice.
      const id = `${game.white}|${game.black}|${game.year}|${game.moves}`;
      if (seen.has(id)) continue;
      seen.add(id);
      if (game.year) years.push(game.year);
      const position = Chess.default();
      for (const text of game.moves.split(' ')) {
        const move = parseUci(text)!;
        const uci = standardUci(position, move);
        const key = positionKey(makeFen(position.toSetup()));
        let moves = positions.get(key);
        if (!moves) positions.set(key, (moves = new Map()));
        const stats = moves.get(uci);
        if (!stats) moves.set(uci, { w: 0, d: 0, b: 0, best: game, [game.result]: 1 });
        else {
          stats[game.result]++;
          if (game.elo > stats.best.elo) stats.best = game;
        }
        position.play(move);
      }
    }
  }

  const surname = (name: string) => name.split(',')[0]!.trim();
  const book: Record<string, [string, number, number, number, string][]> = {};
  let kept = 0;
  for (const [key, moves] of positions) {
    const rows = [...moves]
      .map(([uci, s]) => ({ uci, s, games: s.w + s.d + s.b }))
      .sort((a, b) => b.games - a.games);
    if (rows.reduce((sum, row) => sum + row.games, 0) < MIN_POSITION_GAMES) continue;
    const common = rows.filter((row) => row.games >= MIN_MOVE_GAMES);
    if (common.length === 0) continue;
    kept++;
    book[key] = common.map(({ uci, s }) => [
      uci,
      s.w,
      s.d,
      s.b,
      `${surname(s.best.white)}–${surname(s.best.black)}${s.best.year ? `, ${s.best.year}` : ''}`,
    ]);
  }
  await mkdir(OUT, { recursive: true });
  const meta = {
    games: seen.size,
    scanned,
    positions: kept,
    from: years.reduce((a, b) => Math.min(a, b), Infinity),
    to: years.reduce((a, b) => Math.max(a, b), 0),
  };
  const json = JSON.stringify({ meta, positions: book });
  await writeFile(new URL('masters.json', OUT), json);
  console.log(meta, `${(json.length / 1e6).toFixed(1)} MB`);
}

await mkdir(CACHE, { recursive: true });
const urls = (await (await fetch(LIST)).text()).trim().split('\n');
await extract(urls);
await aggregate();
