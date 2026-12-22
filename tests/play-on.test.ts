import { describe, expect, it } from 'vitest';
import { endingOf } from '../src/lib/analysis/ending';
import { replay } from '../src/lib/analysis/position';
import type { Engine, EngineWorker } from '../src/lib/engine/engine';
import { Opponent, strengthFor } from '../src/lib/engine/opponent';
import { Scales } from '../src/lib/engine/weigh';
import { cp, uciMoves } from './helpers';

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
    expect(strengthFor(1047)).toBe(1320);
    expect(strengthFor(1836)).toBe(1840);
    expect(strengthFor(4000)).toBe(3190);
    expect(strengthFor(undefined)).toBe(1320);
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
