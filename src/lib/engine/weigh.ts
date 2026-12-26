import { winChance } from '../analysis/judge';
import { finalEvaluation, replay } from '../analysis/position';
import type { Evaluation } from '../types';
import { Engine } from './engine';

/** You're waiting for the answer to one move, so there's time to be thorough. */
const NODES = 400_000;

/** Weighs positions and moves, with an engine that only starts once it's needed. */
export class Scales {
  #engine: Engine | null = null;
  #known = new Map<string, Promise<Evaluation>>();
  /** The engine looks at one position at a time, so the rest wait their turn. */
  #last: Promise<unknown> = Promise.resolve();

  constructor(private readonly create: () => Engine = () => new Engine()) {}

  look(fen: string): Promise<Evaluation> {
    const over = finalEvaluation(fen);
    if (over) return Promise.resolve(over);
    let result = this.#known.get(fen);
    if (!result) {
      result = this.#last.then(() => (this.#engine ??= this.create()).evaluate(fen, NODES));
      this.#known.set(fen, result);
      this.#last = result.catch(() => {
        this.#known.delete(fen);
        this.#engine = null;
      });
    }
    return result;
  }

  /** The win chance of whoever plays the move, once it's on the board. */
  async chanceAfter(fen: string, uci: string): Promise<number> {
    const { score } = await this.look(replay([uci], fen)!.fens[1]!);
    return winChance(score, fen.split(' ')[1] === 'b' ? 'black' : 'white');
  }

  stop() {
    this.#engine?.stop();
    this.#engine = null;
  }
}
