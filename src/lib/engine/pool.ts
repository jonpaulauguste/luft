import type { Evaluator } from '../analysis/analyze';
import type { Evaluation } from '../types';
import { Engine } from './engine';

interface Job {
  fens: string[];
  nodes: number;
  resolve: (results: Evaluation[]) => void;
  reject: (error: unknown) => void;
}

/** Leaves a core free so the page stays responsive. */
export const defaultPoolSize = () =>
  Math.min(8, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));

/** Spreads runs of positions over several engines. */
export class EnginePool implements Evaluator {
  #engines: Engine[];
  #idle: Engine[];
  #jobs: Job[] = [];

  constructor(size = defaultPoolSize(), create: () => Engine = () => new Engine()) {
    this.#engines = Array.from({ length: size }, create);
    this.#idle = [...this.#engines];
  }

  /**
   * Looks at the positions in the order given. One engine takes the whole run and starts it afresh,
   * so the results are the same however many engines there are.
   */
  evaluate(fens: string[], nodes: number): Promise<Evaluation[]> {
    return new Promise((resolve, reject) => {
      this.#jobs.push({ fens, nodes, resolve, reject });
      this.#next();
    });
  }

  stop() {
    for (const job of this.#jobs.splice(0)) {
      job.reject(new DOMException('Engine stopped', 'AbortError'));
    }
    this.#idle = [];
    this.#engines.forEach((engine) => engine.stop());
  }

  #next() {
    const engine = this.#idle.pop();
    if (!engine) return;
    const job = this.#jobs.shift();
    if (!job) {
      this.#idle.push(engine);
      return;
    }
    this.#run(engine, job)
      .then((results) => {
        this.#idle.push(engine);
        job.resolve(results);
        this.#next();
      })
      .catch(job.reject);
  }

  async #run(engine: Engine, { fens, nodes }: Job): Promise<Evaluation[]> {
    const results: Evaluation[] = [];
    for (const [i, fen] of fens.entries()) {
      results.push(await engine.evaluate(fen, nodes, i === 0));
    }
    return results;
  }
}
