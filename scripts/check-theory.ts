// Has Stockfish look at every position in the lessons, and lists the taught moves that
// cost noticeable win chance, so a person can decide whether they belong.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { createInterface } from 'node:readline';
import { winChance } from '../src/lib/analysis/judge.ts';
import { finalEvaluation, moveToSan } from '../src/lib/analysis/position.ts';
import { readLessons, type SourceLine } from './lesson-source.ts';

const ENGINE = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js');
const CACHE = new URL('../.cache/theory-looks.json', import.meta.url);
const NODES = 250_000;
const DEEP_NODES = 3_000_000;
const NOTICEABLE = 6;

interface Look {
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

async function lookAll(fens: Iterable<string>, nodes: number) {
  const wanted = [...new Set(fens)].filter((fen) => !finalEvaluation(fen));
  const queue = wanted.filter((fen) => !cache.has(`${nodes} ${fen}`));
  await Promise.all(
    Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
      const engine = start();
      for (let fen = queue.pop(); fen; fen = queue.pop()) {
        cache.set(`${nodes} ${fen}`, await engine.look(fen, nodes));
      }
      engine.stop();
    }),
  );
  writeFileSync(CACHE, JSON.stringify([...cache]));
  return new Map(wanted.map((fen) => [fen, cache.get(`${nodes} ${fen}`)!]));
}

const lessons = await readLessons();
const taught = lessons.flatMap((lesson) =>
  lesson.lines.flatMap((line) =>
    line.moves.map((move, ply) => ({ lesson, line, move, ply, white: ply % 2 === 0 })),
  ),
);
const chance = ({ cp }: Look, white: boolean) =>
  winChance({ type: 'cp', value: cp }, white ? 'white' : 'black');
const loss = (looks: Map<string, Look>, { move, white }: (typeof taught)[number]) => {
  const [before, after] = [looks.get(move.fenBefore), looks.get(move.fen)];
  return before && after ? chance(before, white) - chance(after, white) : 0;
};

const quick = await lookAll(
  taught.flatMap(({ move }) => [move.fenBefore, move.fen]),
  NODES,
);
const suspects = taught.filter((entry) => loss(quick, entry) >= NOTICEABLE - 2);
const deep = await lookAll(
  suspects.flatMap(({ move }) => [move.fenBefore, move.fen]),
  DEEP_NODES,
);

console.log(`${quick.size} positions checked, ${deep.size} of them again in depth.\n`);
const seen = new Set<string>();
const traps = new Set<SourceLine>();
for (const entry of suspects) {
  const { lesson, line, move, ply, white } = entry;
  const cost = loss(deep, entry);
  if (cost < NOTICEABLE || seen.has(move.fen)) continue;
  seen.add(move.fen);
  if (line.trap) {
    traps.add(line);
    continue;
  }
  const best = moveToSan(move.fenBefore, deep.get(move.fenBefore)!.best);
  console.log(
    `${lesson.id}, ${line.name}: ` +
      `${Math.floor(ply / 2) + 1}${white ? '.' : '…'}${move.san} costs ${Math.round(cost)}, ${best} is better`,
  );
}
for (const { id, lines } of lessons) {
  for (const line of lines) {
    if (line.trap && !traps.has(line)) console.log(`${id}: nothing goes wrong in "${line.name}"`);
  }
}
console.log('\nWhere each line ends (pawns, from White’s side):');
for (const { id, lines } of lessons) {
  const ends = lines.map((line) => {
    const last = quick.get(line.moves.at(-1)!.fen);
    return `${line.id} ${last ? (last.cp / 100).toFixed(1) : 'mate'}`;
  });
  console.log(`${id}: ${ends.join(', ')}`);
}
