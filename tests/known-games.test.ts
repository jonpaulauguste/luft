import { afterAll, describe, expect, it } from 'vitest';
import { analyzeGame } from '../src/lib/analysis/analyze';
import { reportOn } from '../src/lib/analysis/insights';
import { explainMove } from '../src/lib/coach/review';
import { EnginePool } from '../src/lib/engine/pool';
import { makeGame, nodeEngine } from './helpers';

/** Short games with textbook errors, checked with the real engine. */
describe('known mistakes', () => {
  const pool = new EnginePool(2, nodeEngine);
  afterAll(() => pool.stop());

  const examine = async (sans: string, color: 'white' | 'black') => {
    const game = makeGame(sans, { color });
    const analysis = await analyzeGame(game, pool);
    return { analysis, report: reportOn(game, analysis)! };
  };

  it('sees the move that walks into mate', async () => {
    const { analysis, report } = await examine('e4 e5 Qh5 Ke7 Qxe5#', 'black');
    expect(report.yours).toHaveLength(1);
    const [mistake] = report.yours;
    expect(mistake).toMatchObject({ kind: 'allowed-mate', phase: 'opening' });
    expect(mistake!.move).toMatchObject({ san: 'Ke7', severity: 'blunder' });
    const advice = explainMove({
      move: mistake!.move,
      fenBefore: report.replay.fens[3]!,
      fenAfter: report.replay.fens[4]!,
      before: analysis.positions[3]!,
      after: analysis.positions[4]!,
    });
    expect(advice.headline).toBe('Ke7 is a blunder');
    expect(advice.detail).toContain('mate in 1, starting with Qxe5#');
  }, 60_000);

  it('sees a queen left where it can be taken', async () => {
    const { report } = await examine('e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 Nxe5 Nxe5 Qh5 Nxh5', 'white');
    const queen = report.yours.find((mistake) => mistake.move.san === 'Qh5');
    expect(queen).toMatchObject({ kind: 'lost-material' });
    expect(queen!.move.severity).toBe('blunder');
  }, 60_000);

  it('sees a mate that was missed', async () => {
    const { report } = await examine('e4 e5 Bc4 Nc6 Qh5 Nf6 a3 Nxh5', 'white');
    const missed = report.yours.find((mistake) => mistake.move.san === 'a3');
    expect(missed?.kind).toBe('missed-mate');
  }, 60_000);

  it('finds nothing wrong in a sound opening', async () => {
    const { report } = await examine('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6', 'white');
    expect(report.yours).toEqual([]);
    expect(report.theirs).toEqual([]);
  }, 60_000);

  it('gives the same answer twice', async () => {
    const engine = nodeEngine();
    const fen = 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3';
    const first = await engine.evaluate(fen, 50_000);
    await engine.evaluate('8/8/4kpp1/3p4/3P1PP1/4K3/8/8 w - - 0 50', 50_000);
    expect(await engine.evaluate(fen, 50_000)).toEqual(first);
    engine.stop();
  }, 60_000);
});
