import { afterAll, describe, expect, it } from 'vitest';
import { analyzeGame, DEEP_NODES } from '../src/lib/analysis/analyze';
import { reportOn } from '../src/lib/analysis/insights';
import { judgeMoves } from '../src/lib/analysis/judge';
import { replay } from '../src/lib/analysis/position';
import { explainMove } from '../src/lib/coach/review';
import { swingsIn, triedMove } from '../src/lib/analysis/swings';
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
      yours: true,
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

  it('says a queen is lost, and names the winning capture instead', async () => {
    // Black to move. The queen on b3 is attacked along the third rank by the rook on g3.
    const fen = '2r3k1/5p2/p2p2p1/3P2Bn/1p6/1q4R1/1bN1QP2/3K3R b - - 1 32';
    const played = replay(['b2e5'], fen)!;
    const positions = await Promise.all(played.fens.map((f) => pool.evaluate(f, DEEP_NODES)));
    const [before, after] = [positions[0]!, positions[1]!];
    const move = judgeMoves(played.moves, positions)[0]!;
    const [fenBefore, fenAfter] = [played.fens[0]!, played.fens[1]!];
    const advice = explainMove({ move, fenBefore, fenAfter, before, after, yours: true });
    expect(advice.headline).toBe('Be5 is a blunder');
    expect(advice.detail).toMatch(/^Loses your queen.*, starting with Rxb3\./);
    expect(advice.detail).toContain('Nxg3');
    expect(advice.betterLine).toMatch(/^32\.\.\. Nxg3/);
  }, 60_000);

  it('finds the big jumps for both sides, from your point of view', async () => {
    const { analysis, report } = await examine('e4 e5 Nf3 Qg5 Nxg5 a6 Nxh7', 'white');
    const swings = swingsIn(report.replay, analysis, 'white');
    const theirs = swings.find((swing) => swing.san === 'Qg5')!;
    expect(theirs).toMatchObject({ ply: 3, yours: false, severity: 'blunder' });
    expect(theirs.to).toBeGreaterThan(theirs.from + 15);
    expect(theirs.why).toContain('Loses the queen');
    expect(swingsIn(report.replay, analysis, 'white', 4).every(({ ply }) => ply >= 4)).toBe(true);
    const tried = triedMove(3, report.replay.fens[3]!, 'd8g5', [
      analysis.positions[3]!,
      analysis.positions[4]!,
    ]);
    expect(tried).toMatchObject({ ply: 3, san: 'Qg5', yours: true, tried: true });
    expect(tried.to).toBeLessThan(tried.from - 15);
    expect(tried.why).toContain('Loses your queen');
  }, 60_000);

  it('names the best move after one that is merely fine', async () => {
    const { analysis, report } = await examine('e4 e5 Nf3 Nc6 a3 a6', 'white');
    const at = 4;
    const [before, after] = [analysis.positions[at]!, analysis.positions[at + 1]!];
    const [fenBefore, fenAfter] = [report.replay.fens[at]!, report.replay.fens[at + 1]!];
    const move = { ...report.moves[at]!, severity: null };
    const advice = explainMove({ move, fenBefore, fenAfter, before, after, yours: true });
    expect(advice.headline).toBe('a3 is fine');
    expect(advice.detail).toMatch(/^The best move was \w+\.$/);
    expect(advice.betterLine).toMatch(/^3\. /);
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
