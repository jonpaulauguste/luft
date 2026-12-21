// Measures how fast the engine is at each node count, and how far its verdict sits
// from a much deeper search. Used to choose the budgets in src/lib/engine/budget.ts.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
import { createInterface } from 'node:readline';

const enginePath = createRequire(import.meta.url).resolve(
  'stockfish/bin/stockfish-19-lite-single.js',
);
const REFERENCE = 4_000_000;
const BUDGETS = [25_000, 50_000, 100_000, 200_000, 400_000, 800_000];
const FENS = [
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
  'rnbqkb1r/pp3ppp/2p1pn2/3p4/2PP4/2N2N2/PP2PPPP/R1BQKB1R w KQkq - 0 5',
  'r1bq1rk1/pp2bppp/2n1pn2/2pp4/2PP4/2N1PN2/PPQ1BPPP/R1B2RK1 w - - 0 9',
  'r2q1rk1/1b2bppp/ppnppn2/8/2P1P3/1PN1BN2/P3BPPP/R2Q1RK1 w - - 0 12',
  'r1b2rk1/pp1nqppp/2p1pn2/8/2BP4/2N1PN2/PP3PPP/2RQ1RK1 w - - 0 11',
  '2rq1rk1/pb1n1ppN/4p3/1pb5/3P1Pn1/P1N5/1PQ1B1PP/R1B2RK1 b - - 0 16',
  'r4rk1/pp2ppbp/2np1np1/q7/2PNP3/2N1BP2/PP1Q2PP/R3KB1R w KQ - 1 11',
  '2r3k1/5pp1/p2p3p/1p1Pp3/4P3/1P1q1P2/P2Q2PP/2R3K1 w - - 0 27',
  '8/pp3pk1/2p3p1/3n4/3P2P1/1P3K2/P4P2/4B3 w - - 0 34',
  '8/8/4kpp1/3p4/3P1PP1/4K3/8/8 w - - 0 50',
  '3r2k1/p4ppp/1p6/8/2P5/1P4P1/P4P1P/3R2K1 b - - 0 28',
  '6k1/5p2/6p1/8/7p/8/6PP/6K1 b - - 0 1',
];

const winPercent = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

function start() {
  const child = spawn(process.execPath, [enginePath], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout });
  const run = (fen, nodes) =>
    new Promise((resolve) => {
      let score = 0;
      let startedAt = 0;
      const onLine = (line) => {
        if (line === 'readyok') {
          startedAt = performance.now();
          child.stdin.write(`position fen ${fen}\ngo nodes ${nodes}\n`);
        }
        const found = /score (cp|mate) (-?\d+)/.exec(line);
        if (found) score = found[1] === 'cp' ? +found[2] : Math.sign(+found[2] || -1) * 10_000;
        if (line.startsWith('bestmove')) {
          lines.off('line', onLine);
          resolve({ win: winPercent(score), ms: performance.now() - startedAt });
        }
      };
      lines.on('line', onLine);
      child.stdin.write('ucinewgame\nisready\n');
    });
  return { run, stop: () => child.kill() };
}

const queue = [...FENS];
const rows = [];
await Promise.all(
  Array.from({ length: Math.max(1, availableParallelism() - 1) }, async () => {
    const engine = start();
    for (let fen = queue.pop(); fen; fen = queue.pop()) {
      const reference = await engine.run(fen, REFERENCE);
      for (const nodes of BUDGETS) {
        const result = await engine.run(fen, nodes);
        rows.push({ nodes, ms: result.ms, error: Math.abs(result.win - reference.win) });
      }
    }
    engine.stop();
  }),
);

console.table(
  BUDGETS.map((nodes) => {
    const at = rows.filter((row) => row.nodes === nodes);
    const mean = (key) => at.reduce((sum, row) => sum + row[key], 0) / at.length;
    return {
      nodes,
      'mean ms': Math.round(mean('ms')),
      'mean error (win %)': mean('error').toFixed(1),
      'worst error (win %)': Math.max(...at.map((row) => row.error)).toFixed(1),
    };
  }),
);
