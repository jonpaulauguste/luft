import { describe, expect, it } from 'vitest';
import { endingOf } from '../src/lib/analysis/ending';
import { replay } from '../src/lib/analysis/position';
import type { Engine, EngineWorker } from '../src/lib/engine/engine';
import { positionKey } from '../src/lib/book/key';
import { Book } from '../src/lib/book/book';
import { Responder } from '../src/lib/engine/responder';
import { pickCasually, spreadFor } from '../src/lib/engine/casual';
import { Opponent, strengthFor } from '../src/lib/engine/opponent';
import { Scales } from '../src/lib/engine/weigh';
import { cp, nodeWorker, uciMoves } from './helpers';

describe('how a game ends', () => {
  const after = (sans: string) => endingOf(replay(uciMoves(sans))!);
  it('knows checkmate, stalemate and an open game', () => {
    expect(after('e4 e5 Qh5 Nc6 Bc4 Nf6 Qxf7')).toEqual({ winner: 'white', how: 'by checkmate' });
    expect(after('e4 e5')).toBeNull();
    const stuck = replay([], '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')!;
    expect(endingOf(stuck)).toEqual({ winner: null, how: 'by stalemate' });
    const bare = replay([], '7k/8/6K1/8/8/8/8/8 b - - 0 1')!;
    expect(endingOf(bare)).toEqual({ winner: null, how: 'by insufficient material' });
  });
  it('calls a draw when a position comes up three times', () => {
    const shuffle = 'Nf3 Nf6 Ng1 Ng8';
    expect(after(shuffle)).toBeNull();
    expect(after(`${shuffle} ${shuffle}`)).toEqual({ winner: null, how: 'by repetition' });
  });
  it('calls a draw after 50 quiet moves', () => {
    const quiet = replay([], '7k/8/6K1/8/8/8/8/R7 b - - 100 90')!;
    expect(endingOf(quiet)?.how).toBe('by the 50-move rule');
  });
});

describe('the opponent', () => {
  it('starts from your rating, within what the engine can do', () => {
    expect(strengthFor(1047)).toBe(1050);
    expect(strengthFor(250)).toBe(400);
    expect(strengthFor(1836)).toBe(1840);
    expect(strengthFor(4000)).toBe(3190);
    expect(strengthFor(undefined)).toBe(1000);
  });
  it('limits its strength and answers from the moves played', async () => {
    const sent: string[] = [];
    const worker: EngineWorker = {
      postMessage: (line: string) => {
        sent.push(line);
        if (line.startsWith('go')) {
          queueMicrotask(() => {
            for (const data of ['info depth 1', 'bestmove e7e5 ponder g1f3']) {
              worker.onmessage?.call(worker as Worker, { data } as MessageEvent);
            }
          });
        }
      },
      terminate: () => undefined,
      onmessage: null,
      onerror: null,
    };
    const opponent = new Opponent(1500, () => worker);
    expect(await opponent.reply(['e2e4'])).toBe('e7e5');
    expect(sent).toContain('setoption name UCI_LimitStrength value true');
    expect(sent).toContain('setoption name UCI_Elo value 1500');
    expect(sent).toContain('position startpos moves e2e4');
    opponent.strength = 1800;
    await opponent.reply(['e2e4']);
    expect(sent).toContain('setoption name UCI_Elo value 1800');
  });
});

describe('easier opponents', () => {
  const options = [
    { uci: 'e2e4', score: 40 },
    { uci: 'a2a3', score: 0 },
    { uci: 'g2g4', score: -160 },
  ];
  /** How often the best move is chosen, over evenly spread draws. */
  const bestShare = (strength: number) => {
    const draws = Array.from({ length: 200 }, (_, i) => (i + 0.5) / 200);
    const picks = draws.map((draw) => pickCasually(options, spreadFor(strength), () => draw));
    return picks.filter((uci) => uci === 'e2e4').length / picks.length;
  };
  it('finds the best move less often the weaker it is', () => {
    const shares = [400, 700, 1000, 1310].map(bestShare);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
    expect(new Set(shares).size).toBe(4);
  });
  it('still sees a mate, and copes when every move loses', () => {
    const mate = [...options, { uci: 'd1h5', score: Infinity }];
    expect(pickCasually(mate, spreadFor(400), () => 0.5)).toBe('d1h5');
    const lost = [{ uci: 'e1d1', score: -Infinity }];
    expect(pickCasually(lost, spreadFor(400), () => 0.99)).toBe('e1d1');
  });
  it('plays legal moves with the real engine, above and below its own limit', async () => {
    const opponent = new Opponent(400, nodeWorker);
    const moves = uciMoves('e4 e5 Nf3');
    for (const strength of [400, 2000, 900]) {
      opponent.strength = strength;
      expect(replay([...moves, await opponent.reply(moves)])).not.toBeNull();
    }
    opponent.stop();
  }, 30_000);
});

describe('answering any opening', () => {
  const start = replay([])!.fens[0]!;
  const book = new Book({
    games: 4,
    moves: { [positionKey(start)]: 'e2e4 3 d2d4 1' },
    names: { [positionKey(replay(uciMoves('e4 c5'))!.fens[2]!)]: 'Sicilian Defence' },
  });
  it('chooses book moves as often as strong players do', () => {
    expect(book.movesIn(start)).toEqual([
      { uci: 'e2e4', games: 3 },
      { uci: 'd2d4', games: 1 },
    ]);
    expect(book.pick(start, () => 0.7)).toBe('e2e4');
    expect(book.pick(start, () => 0.8)).toBe('d2d4');
    expect(book.pick(replay(['e2e4'])!.fens[1]!)).toBeNull();
  });
  it('keeps the last name an opening reached', () => {
    expect(book.nameOf(replay(uciMoves('e4 c5 Nf3 d6'))!.fens)).toBe('Sicilian Defence');
    expect(book.nameOf(replay(uciMoves('d4'))!.fens)).toBeNull();
  });
  it('turns to the engine past the book, or without one', async () => {
    const asked: [string[], number][] = [];
    const fake = {
      strength: 0,
      reply: (moves: string[]) => {
        asked.push([moves, fake.strength]);
        return Promise.resolve('c7c5');
      },
      stop: () => undefined,
    };
    const engine = fake as unknown as Opponent;
    const responder = new Responder(
      () => Promise.resolve(book),
      () => engine,
    );
    expect(['e2e4', 'd2d4']).toContain(await responder.reply([], 1500));
    expect(asked).toHaveLength(0);
    expect(await responder.reply(['e2e4'], 1500)).toBe('c7c5');
    await responder.reply(['e2e4'], 1800);
    expect(asked.map(([, strength]) => strength)).toEqual([1500, 1800]);
    const alone = new Responder(
      () => Promise.reject(new Error('offline')),
      () => engine,
    );
    expect(await alone.reply([], 2000)).toBe('c7c5');
  });
});

describe('weighing a move', () => {
  const start = replay([])!.fens[0]!;
  it('gives the win chance of whoever moved', async () => {
    const engine = { evaluate: () => Promise.resolve(cp(300)), stop: () => undefined };
    const scales = new Scales(() => engine as unknown as Engine);
    expect(await scales.chanceAfter(start, 'e2e4')).toBeGreaterThan(70);
    const black = replay(['e2e4'])!.fens[1]!;
    expect(await scales.chanceAfter(black, 'e7e5')).toBeLessThan(30);
  });
  it('starts a new engine after one stops', async () => {
    let started = 0;
    const scales = new Scales(() => {
      const broken = started++ === 0;
      const evaluate = () =>
        broken ? Promise.reject(new Error('stopped')) : Promise.resolve(cp(0));
      return { evaluate, stop: () => undefined } as unknown as Engine;
    });
    await expect(scales.chanceAfter(start, 'e2e4')).rejects.toThrow();
    expect(await scales.chanceAfter(start, 'e2e4')).toBeCloseTo(50);
  });
});
