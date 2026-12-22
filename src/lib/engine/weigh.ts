import { DEEP_NODES } from '../analysis/analyze';
import { winChance } from '../analysis/judge';
import { finalEvaluation, replay } from '../analysis/position';
import { Engine } from './engine';

/** Weighs single moves, with an engine that only starts once it's needed. */
export class Scales {
  #engine: Engine | null = null;

  constructor(private readonly create: () => Engine = () => new Engine()) {}

  /** The win chance of whoever plays the move, once it's on the board. */
  async chanceAfter(fen: string, uci: string): Promise<number> {
    const reached = replay([uci], fen)!.fens[1]!;
    try {
      const result =
        finalEvaluation(reached) ??
        (await (this.#engine ??= this.create()).evaluate(reached, DEEP_NODES));
      return winChance(result.score, fen.split(' ')[1] === 'b' ? 'black' : 'white');
    } catch (error) {
      this.#engine = null;
      throw error;
    }
  }

  stop() {
    this.#engine?.stop();
    this.#engine = null;
  }
}
