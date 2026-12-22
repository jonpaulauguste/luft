// Asks Stockfish about many positions at once, and remembers the answers.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { createInterface } from 'node:readline';
import { winChance } from '../src/lib/analysis/judge.ts';
import { finalEvaluation } from '../src/lib/analysis/position.ts';

const ENGINE = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js');
const CACHE = new URL('../.cache/theory-looks.json', import.meta.url);
export const NODES = 250_000;
export const DEEP_NODES = 3_000_000;
/** Points of win chance. */
export const NOTICEABLE = 6;

export interface Look {
  cp: number;
  best: string;
}

function start() {
  const child = spawn(process.execPath, [ENGINE], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout });
  const look = (fen: string, nodes: number) =>
    new Promise<Look>((resolve) => {
      const sign = fen.includes(' w ') ? 1 : -1;
      let cp = 0;
      const onLine = (line: string) => {
        const found = /score (cp|mate) (-?\d+)/.exec(line);
        if (found) cp = found[1] === 'cp' ? +found[2]! : Math.sign(+found[2]!) * 10_000;
        if (!line.startsWith('bestmove')) return;
        lines.off('line', onLine);
        resolve({ cp: cp * sign, best: line.split(' ')[1]! });
      };
      lines.on('line', onLine);
      child.stdin.write(`position fen ${fen}\ngo nodes ${nodes}\n`);
    });
  return { look, stop: () => child.kill() };
}

// Results are kept, so after an edit only the new positions take time.
const cache = new Map<string, Look>(
  existsSync(CACHE) ? (JSON.parse(readFileSync(CACHE, 'utf8')) as [string, Look][]) : [],
);

const save = () => writeFileSync(CACHE, JSON.stringify([...cache]));

export async function lookAll(fens: Iterable<string>, nodes: number) {
  const wanted = [...new Set(fens)].filter((fen) => !finalEvaluation(fen));
  const queue = wanted.filter((fen) => !cache.has(`${nodes} ${fen}`));
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
      const engine = start();
      for (let fen = queue.pop(); fen; fen = queue.pop()) {
        cache.set(`${nodes} ${fen}`, await engine.look(fen, nodes));
        // Kept along the way, so stopping early doesn't lose the work.
        if (cache.size % 200 === 0) save();
      }
      engine.stop();
    }),
  );
  save();
  return new Map(wanted.map((fen) => [fen, cache.get(`${nodes} ${fen}`)!]));
}

/** The win chance of the side given, from 0 to 100. */
export const chanceIn = ({ cp }: Look, white: boolean) =>
  winChance({ type: 'cp', value: cp }, white ? 'white' : 'black');
