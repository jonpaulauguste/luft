// Builds public/masters from Lichess's archive of broadcast tournament games, and keeps
// every strong game in .cache/games for build-theory.ts.
//
//   npm run games           downloads about 1 GB the first time, then reuses .cache
//
// Source: https://database.lichess.org/#broadcasts (CC BY-SA 4.0)
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { winChance } from '../src/lib/analysis/judge.ts';
import { hash } from '../src/lib/book/key.ts';
import { packChances, packMoves } from '../src/lib/masters/codec.ts';
import type { MasterFile, MasterRow } from '../src/lib/masters/games.ts';
import { PLAYERS } from '../src/lib/masters/players.ts';
import { fullName, isMasterGame, type FullGame } from './book-filter.ts';

const LIST = 'https://database.lichess.org/broadcast/list.txt';
const RAW = new URL('../.cache/raw/', import.meta.url);
const GAMES = new URL('../.cache/games/', import.meta.url);
const OUT = new URL('../public/masters/', import.meta.url);
/** Shorter games are nearly all agreed draws or broken recordings. */
const MIN_PLIES = 30;

const monthOf = (url: string) => /\d{4}-\d{2}/.exec(url)![0];

async function download(urls: string[]) {
  // One at a time, to be polite to Lichess.
  for (const url of urls) {
    const file = new URL(url.split('/').at(-1)!, RAW);
    if (existsSync(file) || existsSync(new URL(`${monthOf(url)}.json`, GAMES))) continue;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    const partial = new URL(`${file.href}.part`);
    await writeFile(partial, Buffer.from(await response.arrayBuffer()));
    await rename(partial, file);
  }
}

async function extract(urls: string[]) {
  const pending = urls.filter((url) => !existsSync(new URL(`${monthOf(url)}.json`, GAMES)));
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
      const worker = new Worker(new URL('games-worker.mjs', import.meta.url));
      for (let url = pending.shift(); url; url = pending.shift()) {
        const path = new URL(url.split('/').at(-1)!, RAW);
        const { total, games } = await new Promise<{ total: number; games: FullGame[] }>(
          (resolve, reject) => {
            worker.once('message', resolve).once('error', reject);
            worker.postMessage(path.pathname);
          },
        );
        await writeFile(new URL(`${monthOf(url)}.json`, GAMES), JSON.stringify(games));
        console.log(`${monthOf(url)}: kept ${games.length} of ${total}`);
      }
      await worker.terminate();
    }),
  );
}

/** Tenths of a pawn to White's win chance. */
const toChance = (value: number) =>
  winChance(
    Math.abs(value) === 99
      ? { type: 'mate', value: Math.sign(value) }
      : { type: 'cp', value: value * 10 },
    'white',
  );

function toRow(game: FullGame): MasterRow {
  const names = [game.white, game.black].map((name, i) => {
    const id = i === 0 ? game.whiteId : game.blackId;
    return PLAYERS.find((player) => player.fide === id)?.name ?? fullName(name);
  }) as [string, string];
  const date = (game.date ?? '').replaceAll('.', '-').replace(/-\?\?/g, '');
  return [
    hash(`${names.join()} ${date} ${game.moves}`),
    ...names,
    game.whiteElo,
    game.blackElo,
    game.result,
    date,
    game.event.trim(),
    game.round && /^[\d.]+$/.test(game.round) ? game.round : '',
    game.rapid ? 1 : 0,
    game.opening && game.opening !== '?' ? game.opening : '',
    packMoves(game.moves.split(' ')),
    game.evals ? packChances(game.evals.map(toChance)) : '',
  ];
}

async function writeMasters() {
  const rows = new Map(PLAYERS.map(({ fide }) => [fide as number, new Map<string, MasterRow>()]));
  for (const file of (await readdir(GAMES)).sort()) {
    const games = JSON.parse(await readFile(new URL(file, GAMES), 'utf8')) as FullGame[];
    for (const game of games) {
      if (!isMasterGame(game) || game.moves.split(' ').length < MIN_PLIES) continue;
      for (const id of [game.whiteId, game.blackId]) {
        const own = id ? rows.get(id) : undefined;
        if (!own) continue;
        // The same game is sometimes broadcast twice, so its moves are its identity.
        const seen = own.get(game.moves);
        if (!seen || (!seen[12] && game.evals)) own.set(game.moves, toRow(game));
      }
    }
  }
  await mkdir(OUT, { recursive: true });
  for (const { id, name, fide } of PLAYERS) {
    const games = [...rows.get(fide)!.values()].sort((a, b) => b[6].localeCompare(a[6]));
    const file: MasterFile = { name, games };
    const json = JSON.stringify(file);
    await writeFile(new URL(`${id}.json`, OUT), json);
    console.log(
      `${name}: ${games.length} games, ${games.at(-1)?.[6]} to ${games[0]?.[6]},`,
      `${games.filter((row) => row[12]).length} with evaluations, ${(json.length / 1e3).toFixed(0)} KB`,
    );
  }
}

await Promise.all([RAW, GAMES].map((folder) => mkdir(folder, { recursive: true })));
const urls = (await (await fetch(LIST)).text()).trim().split('\n');
await download(urls);
await extract(urls);
await writeMasters();
