import type { Analysis, Evaluation, Game } from '../types';
import { judgeMoves, THRESHOLDS } from './judge';
import { replay } from './position';

/** Raise this when results would change, so stored games get analysed again. */
export const ANALYSIS_VERSION = 1;

/** See docs/engine-budget.md for how these were chosen. */
export const QUICK_NODES = 25_000;
export const CHECK_NODES = 75_000;
export const DEEP_NODES = 250_000;
/** A quick look can undersell a mistake, so a move that lost this much is checked too. */
const SUSPICIOUS = 3;
/** Within this many points of being a mistake or a blunder, a verdict could still tip over. */
const CLOSE_CALL = 2;
const isCloseCall = (loss: number) =>
  [THRESHOLDS.mistake, THRESHOLDS.blunder].some((line) => Math.abs(loss - line) < CLOSE_CALL);
/**
 * How many neighbouring positions one engine looks at in a row. A fixed number, so that a game gets
 * the same verdicts however many engines share it.
 */
export const RUN_LENGTH = 16;

export interface Evaluator {
  /** Looks at the positions in this order, each building on the ones before it. */
  evaluate(fens: string[], nodes: number): Promise<Evaluation[]>;
}

/**
 * Looks at every position quickly, again at both sides of anything that looks like a mistake, and
 * in depth where the verdict is still a close call. Another look can shift a neighbouring move's
 * verdict, so each step repeats until nothing doubtful is left unchecked.
 *
 * Runs go from the end of the game to the start. What the engine learns about a position helps it
 * with the one before, which leads there.
 */
export async function analyzeGame(
  game: Pick<Game, 'id' | 'moves'>,
  evaluator: Evaluator,
): Promise<Analysis> {
  const played = replay(game.moves);
  if (!played) throw new Error('Game contains an illegal move');
  const { fens, moves, end } = played;
  const positions: Evaluation[] = [];
  // A finished game needs no engine to score its last position.
  const last = fens.length - (end ? 2 : 1);
  if (end) {
    const winner = moves.at(-1)!.color === 'white' ? 1 : -1;
    const score: Evaluation['score'] =
      end === 'checkmate' ? { type: 'mate', value: winner } : { type: 'cp', value: 0 };
    positions[last + 1] = { score, line: [], nodes: Number.MAX_SAFE_INTEGER };
  }

  async function look(indexes: number[], nodes: number) {
    const results = await evaluator.evaluate(
      indexes.map((index) => fens[index]!),
      nodes,
    );
    indexes.forEach((index, i) => (positions[index] = results[i]!));
  }

  const runs: number[][] = [];
  for (let start = 0; start <= last; start += RUN_LENGTH) {
    const size = Math.min(RUN_LENGTH, last - start + 1);
    runs.push(Array.from({ length: size }, (_, i) => start + size - 1 - i));
  }
  await Promise.all(runs.map((run) => look(run, QUICK_NODES)));

  async function confirm(nodes: number, doubtful: (loss: number) => boolean) {
    for (;;) {
      const pending = new Set<number>();
      const pairs: number[][] = [];
      for (const { loss, ply } of judgeMoves(moves, positions).reverse()) {
        if (loss < SUSPICIOUS || !doubtful(loss)) continue;
        const pair = [ply + 1, ply].filter(
          (index) => positions[index]!.nodes < nodes && !pending.has(index),
        );
        pair.forEach((index) => pending.add(index));
        if (pair.length > 0) pairs.push(pair);
      }
      if (pairs.length === 0) return;
      await Promise.all(pairs.map((pair) => look(pair, nodes)));
    }
  }
  await confirm(CHECK_NODES, () => true);
  await confirm(DEEP_NODES, isCloseCall);
  return { gameId: game.id, version: ANALYSIS_VERSION, positions };
}
