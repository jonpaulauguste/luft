import { describe, expect, it } from 'vitest';
import {
  analyzeGame,
  CHECK_NODES,
  DEEP_NODES,
  QUICK_NODES,
  RUN_LENGTH,
} from '../src/lib/analysis/analyze';
import { judgeMoves, severityOf, winChance } from '../src/lib/analysis/judge';
import { lineToText, moveToSan, positionFrom, replay } from '../src/lib/analysis/position';
import { exchangeOf, inTimeTrouble, materialGain, phaseOf } from '../src/lib/analysis/tags';
import { parseInfo } from '../src/lib/engine/uci';
import { cp, makeGame, uciMoves } from './helpers';

describe('win chance', () => {
  it('is even at zero and mirrors between colours', () => {
    expect(winChance({ type: 'cp', value: 0 }, 'white')).toBe(50);
    const score = { type: 'cp', value: 180 } as const;
    expect(winChance(score, 'white') + winChance(score, 'black')).toBeCloseTo(100);
    expect(winChance(score, 'white')).toBeGreaterThan(60);
  });
  it('treats mate as certain for the right side', () => {
    expect(winChance({ type: 'mate', value: 3 }, 'white')).toBe(100);
    expect(winChance({ type: 'mate', value: 3 }, 'black')).toBe(0);
    expect(winChance({ type: 'mate', value: -1 }, 'black')).toBe(100);
  });
});

describe('judging moves', () => {
  it('grades by win chance lost', () => {
    expect([4.9, 5, 10, 15].map(severityOf)).toEqual([null, 'inaccuracy', 'mistake', 'blunder']);
  });
  it('never blames the engine’s own choice', () => {
    const { moves } = replay(['e2e4'])!;
    const [judged] = judgeMoves(moves, [cp(300, ['e2e4']), cp(-300)]);
    expect(judged).toMatchObject({ loss: 0, severity: null });
  });
  it('barely counts pawns lost in a game already won', () => {
    const { moves } = replay(['e2e4'])!;
    const [judged] = judgeMoves(moves, [cp(2000, ['d2d4']), cp(1500)]);
    expect(judged!.severity).toBeNull();
  });
});

describe('positions', () => {
  it('writes castling the way the engine does', () => {
    const moves = uciMoves('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6');
    expect(moves[6]).toBe('e1g1');
    expect(replay(moves)!.moves[6]!.san).toBe('O-O');
  });
  it('rejects illegal games', () => {
    expect(replay(['e2e5'])).toBeNull();
  });
  it('formats lines with move numbers from either side', () => {
    const { fens } = replay(['e2e4'])!;
    expect(lineToText(fens[0]!, ['e2e4', 'e7e5', 'g1f3'])).toBe('1. e4 e5 2. Nf3');
    expect(lineToText(fens[1]!, ['e7e5', 'g1f3'])).toBe('1... e5 2. Nf3');
    expect(moveToSan(fens[0]!, 'e2e5')).toBeNull();
  });
});

describe('tags', () => {
  it('measures material after the exchange settles', () => {
    // White can take a defended knight with the queen: +3 then -9.
    const fen = '4k3/2p5/3n4/8/8/8/8/3QK3 w - - 0 1';
    expect(materialGain(positionFrom(fen), ['d1d6', 'c7d6', 'e1e2'], 'white')).toBe(-6);
    const loose = positionFrom('4k3/8/3n4/8/8/8/8/3QK3 w - - 0 1');
    expect(materialGain(loose, ['d1d6', 'e8f7'], 'white')).toBe(3);
    // Quick to compute, so it must agree with the full account of the same exchange.
    expect(exchangeOf(fen, ['d1d6', 'c7d6', 'e1e2'], 'white').gain).toBe(-6);
  });
  it('recognises phases', () => {
    const phase = (fen: string) => phaseOf(positionFrom(fen));
    const start = replay([])!.fens[0]!;
    expect(phase(start)).toBe('opening');
    expect(phase(start.replace(/1$/, '15'))).toBe('middlegame');
    expect(phase('4k3/4r3/8/8/8/8/4R3/4K3 w - - 0 40')).toBe('endgame');
  });
  it('uses the clock you had before moving', () => {
    const game = makeGame('e4 e5 Nf3 Nc6 Bc4', { clocks: [300, 300, 30, 300, 5] });
    expect([0, 2, 4].map((ply) => inTimeTrouble(game, ply))).toEqual([false, false, true]);
    expect(inTimeTrouble({ ...game, timeControl: '1/86400' }, 4)).toBe(false);
  });
});

describe('engine output', () => {
  const line = 'info depth 9 score cp 35 nodes 100 pv e7e5 g1f3';
  it('converts scores to White’s view', () => {
    expect(parseInfo(line, 'white')?.score.value).toBe(35);
    expect(parseInfo(line, 'black')).toEqual({
      score: { type: 'cp', value: -35 },
      line: ['e7e5', 'g1f3'],
    });
  });
  it('ignores bounds and chatter', () => {
    expect(parseInfo('info score cp 35 lowerbound pv e7e5', 'white')).toBeNull();
    expect(parseInfo('info string hello', 'white')).toBeNull();
  });
});

describe('game analysis', () => {
  /** Answers with a score per position, and notes what it was asked. */
  function evaluator(scoreOf: (fen: string, nodes: number) => number) {
    const asked: { plies: number[]; nodes: number }[] = [];
    const evaluate = (fens: string[], nodes: number) => {
      asked.push({ nodes, plies: fens.map(plyOf) });
      return Promise.resolve(fens.map((fen) => cp(scoreOf(fen, nodes), ['a2a3'], nodes)));
    };
    return { asked, evaluate };
  }
  const plyOf = (fen: string) => {
    const [, turn, , , , number] = fen.split(' ');
    return (Number(number) - 1) * 2 + (turn === 'b' ? 1 : 0);
  };
  const game = makeGame('e4 e5 Nf3 Nc6 Bc4 Nf6');

  it('checks what looks like a mistake, and drops it if it was a mirage', async () => {
    const engine = evaluator((fen, nodes) =>
      plyOf(fen) === 5 && nodes === QUICK_NODES ? -400 : 20,
    );
    const analysis = await analyzeGame(game, engine);
    // Both sides of each suspect move, the later position first, and nothing twice.
    expect(engine.asked).toEqual([
      { nodes: QUICK_NODES, plies: [6, 5, 4, 3, 2, 1, 0] },
      { nodes: CHECK_NODES, plies: [6, 5] },
      { nodes: CHECK_NODES, plies: [4] },
    ]);
    const { moves } = replay(game.moves)!;
    expect(judgeMoves(moves, analysis.positions).every((m) => !m.severity)).toBe(true);
  });
  it('looks in depth only where the verdict is a close call', async () => {
    const deep = async (drop: number) => {
      const engine = evaluator((fen) => (plyOf(fen) >= 5 ? -drop : 0));
      await analyzeGame(game, engine);
      return engine.asked.filter(({ nodes }) => nodes === DEEP_NODES).map(({ plies }) => plies);
    };
    // 115 centipawns are 10.4 points, just past the line for a mistake. 400 are far beyond any.
    expect(await deep(115)).toEqual([[5, 4]]);
    expect(await deep(400)).toEqual([]);
  });
  it('splits long games into runs of a fixed length', async () => {
    const shuffle = Array.from({ length: 10 }, () => 'Nf3 Nf6 Ng1 Ng8').join(' ');
    const engine = evaluator(() => 0);
    await analyzeGame(makeGame(shuffle), engine);
    expect(engine.asked.map(({ plies }) => [plies[0], plies.length])).toEqual([
      [RUN_LENGTH - 1, RUN_LENGTH],
      [2 * RUN_LENGTH - 1, RUN_LENGTH],
      [40, 9],
    ]);
  });
  it('scores a finished game without asking the engine', async () => {
    const analysis = await analyzeGame(makeGame('f3 e5 g4 Qh4#'), {
      evaluate: (fens, nodes) => Promise.resolve(fens.map(() => cp(0, ['a2a3'], nodes))),
    });
    expect(analysis.positions.at(-1)!.score).toEqual({ type: 'mate', value: -1 });
    // Backups are JSON, which has no way to write Infinity.
    expect(JSON.parse(JSON.stringify(analysis))).toEqual(analysis);
  });
});
