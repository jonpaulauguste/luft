import { describe, expect, it, vi } from 'vitest';
import { finalEvaluation, replay } from '../src/lib/analysis/position';
import {
  boardMove,
  EMPTY,
  extend,
  isPromotion,
  step,
  typedMove,
} from '../src/lib/analysis/variation';
import { exchangeOf } from '../src/lib/analysis/tags';
import { describeLoss } from '../src/lib/coach/review';
import type { EngineWorker } from '../src/lib/engine/engine';
import { LiveEngine, type LiveResult } from '../src/lib/engine/live';
import { nextToAnalyze } from '../src/lib/state/queue';
import { describeScore, formatScore } from '../src/lib/ui/format';
import { cp, makeGame } from './helpers';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

describe('trying moves', () => {
  it('adds moves, steps through them and branches', () => {
    const line = extend(extend(extend(EMPTY, 'e2e4'), 'e7e5'), 'g1f3');
    expect(line).toEqual({ moves: ['e2e4', 'e7e5', 'g1f3'], at: 3 });
    const back = step(line, -2);
    expect(back.at).toBe(1);
    expect(extend(back, 'e7e5')).toEqual({ ...line, at: 2 });
    expect(extend(back, 'c7c5')).toEqual({ moves: ['e2e4', 'c7c5'], at: 2 });
    expect(step(line, 5).at).toBe(3);
    expect(step(line, -9).at).toBe(0);
  });
  it('castles however the king is moved or typed', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    expect(boardMove(fen, 'e1', 'g1')).toBe('e1g1');
    expect(boardMove(fen, 'e1', 'h1')).toBe('e1g1');
    expect(typedMove(fen, ' O-O-O ')).toBe('e1c1');
    expect(replay(['e1g1'], fen)!.moves[0]!.san).toBe('O-O');
  });
  it('promotes to the chosen piece', () => {
    const fen = '8/P6k/8/8/8/8/8/K7 w - - 0 1';
    expect(isPromotion(fen, 'a7', 'a8')).toBe(true);
    expect(isPromotion(fen, 'a1', 'b1')).toBe(false);
    expect(boardMove(fen, 'a7', 'a8', 'knight')).toBe('a7a8n');
    expect(typedMove(fen, 'a8=R')).toBe('a7a8r');
  });
  it('refuses moves that aren’t legal', () => {
    expect(typedMove(START, 'Zz9')).toBeNull();
    expect(typedMove(START, 'e2e5')).toBeNull();
  });
  it('knows when a line has ended the game', () => {
    expect(finalEvaluation(START)).toBeNull();
    const mate = 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3';
    expect(finalEvaluation(mate)!.score).toEqual({ type: 'mate', value: -1 });
    expect(finalEvaluation('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')!.score.value).toBe(0);
  });
});

describe('naming what was lost', () => {
  const loss = (fen: string, line: string[], color: 'white' | 'black') =>
    describeLoss(exchangeOf(fen, line, color), 'your');
  it('names a piece left hanging', () => {
    expect(loss('3qk3/8/8/3N4/8/8/8/3RK3 b - - 0 1', ['d8d5', 'd1d5', 'e8e7'], 'black')).toBe(
      'your queen for a knight',
    );
    expect(loss('3qk3/8/8/3N4/8/8/8/4K3 b - - 0 1', ['d8d5', 'e1e2'], 'white')).toBe('a knight');
  });
  it('waits for the exchange to settle', () => {
    expect(loss('4k3/8/8/3b4/8/8/8/3RK2B w - - 0 1', ['h1d5'], 'black')).toBeNull();
  });
  it('ignores even trades and stays silent about promotions', () => {
    expect(loss('4k3/8/8/3b4/8/8/8/3RK2B w - - 0 1', ['h1d5', 'e8e7'], 'black')).toBe('a bishop');
    expect(
      loss('4k3/4p3/3b4/8/4N3/8/8/4K3 w - - 0 1', ['e4d6', 'e7d6', 'e1e2'], 'white'),
    ).toBeNull();
    expect(loss('4k3/P7/8/8/8/8/8/4K3 w - - 0 1', ['a7a8q', 'e8e7'], 'black')).toBeNull();
  });
});

describe('live engine', () => {
  function setup() {
    const sent: string[] = [];
    const worker: EngineWorker = {
      onmessage: null,
      onerror: null,
      postMessage: (text: string) => void sent.push(text),
      terminate: vi.fn(),
    };
    const results: [string, LiveResult][] = [];
    const engine = new LiveEngine(
      (fen, result) => void results.push([fen, result]),
      vi.fn(),
      () => worker,
    );
    const say = (data: string) =>
      worker.onmessage!.call(worker as Worker, { data } as MessageEvent<string>);
    const info = (rank: number, cp: number, pv: string) =>
      say(`info depth 9 multipv ${rank} score cp ${cp} nodes 5000 nps 1 time 1 pv ${pv}`);
    return { sent, worker, results, engine, say, info };
  }
  const OTHER = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

  it('reports several lines, best first, without repeating a move', () => {
    const { engine, info, results, say } = setup();
    engine.watch([START]);
    info(1, 30, 'e2e4 e7e5');
    info(2, 20, 'd2d4 d7d5');
    info(1, 35, 'd2d4 g8f6');
    expect(results.at(-1)![1].lines.map((line) => line.line[0])).toEqual(['d2d4']);
    info(2, 31, 'e2e4 e7e5');
    say('bestmove d2d4');
    const [fen, last] = results.at(-1)!;
    expect(fen).toBe(START);
    expect(last).toMatchObject({ done: true, nodes: 5000 });
    expect(last.lines.map((line) => line.score.value)).toEqual([35, 31]);
  });
  it('drops results for a position you’ve left', () => {
    const { engine, info, results, say, sent } = setup();
    engine.watch([START]);
    engine.watch([OTHER]);
    expect(sent.at(-1)).toBe('stop');
    info(1, 30, 'e2e4');
    say('bestmove e2e4');
    expect(results).toEqual([]);
    expect(sent.at(-2)).toBe(`position fen ${OTHER}`);
    // Black is to move, so the engine's plus is White's minus.
    info(1, 25, 'e7e5');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject([OTHER, { lines: [{ score: { type: 'cp', value: -25 } }] }]);
  });
  it('moves on to the next position when one is finished', () => {
    const { engine, info, say, sent } = setup();
    engine.watch([START, OTHER]);
    info(1, 30, 'e2e4');
    engine.watch([START, OTHER]);
    say('bestmove e2e4');
    expect(sent.at(-2)).toBe(`position fen ${OTHER}`);
    expect(sent).not.toContain('stop');
  });
});

describe('analysis order', () => {
  it('starts with the speeds you chose, then does the rest', () => {
    const games = (['bullet', 'rapid', 'bullet'] as const).map((timeClass, i) =>
      makeGame('e4', { id: String(i), timeClass }),
    );
    const done = new Set<string>();
    const order = games.map(() => {
      const next = nextToAnalyze(games, done, (game) => game.timeClass === 'rapid')!;
      done.add(next.id);
      return next.id;
    });
    expect(order).toEqual(['1', '0', '2']);
    expect(nextToAnalyze(games, done, () => true)).toBeUndefined();
  });
});

describe('scores', () => {
  it('writes them the way chess players do', () => {
    expect([143, -260, 3, -3, 0].map((v) => formatScore(cp(v)))).toEqual([
      '+1.4',
      '−2.6',
      '0.0',
      '0.0',
      '0.0',
    ]);
    const mate = (value: number, line = ['a2a3']) =>
      formatScore({ score: { type: 'mate', value }, line, nodes: 1 });
    expect([mate(3), mate(-2), mate(1, []), mate(-1, [])]).toEqual(['M3', '−M2', '1–0', '0–1']);
    expect(describeScore(cp(-260))).toBe('Black is better by 2.6 pawns');
  });
});
