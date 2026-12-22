import type { Analysis, Evaluation, Game } from '../types';
import { judgeMoves } from './judge';
import { replay } from './position';

/** Raise this when results would change, so stored games get analysed again. */
export const ANALYSIS_VERSION = 1;

/** Chosen with `npm run bench`; see docs/engine-budget.md for the measurements. */
export const QUICK_NODES = 100_000;
export const DEEP_NODES = 400_000;

export interface Evaluator {
  evaluate(fen: string, nodes: number): Promise<Evaluation>;
}

/**
 * Looks at every position quickly, then again in depth on both sides of anything that
 * looks like a mistake. A deeper look can shift a neighbouring move's verdict, so this
 * repeats until every reported mistake rests on two deep searches.
 */
export async function analyzeGame(
  game: Pick<Game, 'id' | 'moves'>,
  evaluator: Evaluator,
): Promise<Analysis> {
  const played = replay(game.moves);
  if (!played) throw new Error('Game contains an illegal move');
  const { fens, moves, end } = played;
  const last = fens.length - 1;

  const look = (index: number, nodes: number): Promise<Evaluation> => {
    if (index === last && end) {
      const winner = moves.at(-1)!.color === 'white' ? 1 : -1;
      const score: Evaluation['score'] =
        end === 'checkmate' ? { type: 'mate', value: winner } : { type: 'cp', value: 0 };
      return Promise.resolve({ score, line: [], nodes: Number.MAX_SAFE_INTEGER });
    }
    return evaluator.evaluate(fens[index]!, nodes);
  };

  const positions = await Promise.all(fens.map((_, index) => look(index, QUICK_NODES)));
  for (;;) {
    const unsure = new Set<number>();
    for (const { severity, ply } of judgeMoves(moves, positions)) {
      if (!severity) continue;
      for (const index of [ply, ply + 1]) {
        if (positions[index]!.nodes < DEEP_NODES) unsure.add(index);
      }
    }
    if (unsure.size === 0) break;
    await Promise.all(
      [...unsure].map(async (index) => {
        positions[index] = await look(index, DEEP_NODES);
      }),
    );
  }
  return { gameId: game.id, version: ANALYSIS_VERSION, positions };
}
