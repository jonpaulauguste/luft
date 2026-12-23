import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { Engine, type EngineWorker } from '../src/lib/engine/engine';
import { Chess } from 'chessops/chess';
import { parseSan } from 'chessops/san';
import { standardUci } from '../src/lib/analysis/position';
import type { Evaluation, Game } from '../src/lib/types';

export function uciMoves(sans: string): string[] {
  const position = Chess.default();
  return sans.split(' ').map((san) => {
    const move = parseSan(position, san);
    if (!move) throw new Error(`Illegal move ${san}`);
    const uci = standardUci(position, move);
    position.play(move);
    return uci;
  });
}

export function makeGame(sans: string, overrides: Partial<Game> = {}): Game {
  const moves = uciMoves(sans);
  return {
    id: '00000000-0000-4000-8000-000000000001',
    url: 'https://www.chess.com/game/live/1',
    endTime: 1_700_000_000,
    timeClass: 'rapid',
    timeControl: '600',
    color: 'white',
    result: 'win',
    ending: 'resigned',
    rating: 1200,
    opponent: 'sparring-partner',
    opponentRating: 1210,
    opening: 'Italian Game',
    moves,
    clocks: moves.map(() => 300),
    ...overrides,
  };
}

export const cp = (value: number, line: string[] = [], nodes = 1): Evaluation => ({
  score: { type: 'cp', value },
  line,
  nodes,
});

/** The same Stockfish build the browser runs, started under Node. */
export function nodeWorker(): EngineWorker {
  const path = createRequire(import.meta.url).resolve('stockfish/bin/stockfish-19-lite-single.js');
  const child = spawn(process.execPath, [path], { stdio: ['pipe', 'pipe', 'ignore'] });
  const worker: EngineWorker = {
    onmessage: null,
    onerror: null,
    postMessage: (text: string) => void child.stdin.write(`${text}\n`),
    terminate: () => void child.kill(),
  };
  createInterface({ input: child.stdout }).on('line', (data) =>
    worker.onmessage?.call(worker as Worker, { data } as MessageEvent),
  );
  return worker;
}

export const nodeEngine = () => new Engine(nodeWorker);
