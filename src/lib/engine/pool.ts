import type { Evaluator } from '../analysis/analyze';
import type { Evaluation } from '../types';
import { Engine } from './engine';

interface Job {
  fen: string;
  nodes: number;
  resolve: (result: Evaluation) => void;
  reject: (error: unknown) => void;
}

const CACHE_LIMIT = 5_000;

/** Leaves a core free so the page stays responsive. */
export const defaultPoolSize = () =>
  Math.min(6, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));

/** Spreads positions over several engines and remembers recent results. */
export class EnginePool implements Evaluator {
  #engines: Engine[];
  #idle: Engine[];
  #jobs: Job[] = [];
  #cache = new Map<string, Promise<Evaluation>>();

  constructor(size = defaultPoolSize(), create: () => Engine = () => new Engine()) {
    this.#engines = Array.from({ length: size }, create);
    this.#idle = [...this.#engines];
  }

  evaluate(fen: string, nodes: number): Promise<Evaluation> {
    const key = `${nodes} ${fen}`;
    const known = this.#cache.get(key);
    if (known) return known;
    const result = new Promise<Evaluation>((resolve, reject) => {
      this.#jobs.push({ fen, nodes, resolve, reject });
      this.#next();
    });
    if (this.#cache.size >= CACHE_LIMIT) this.#cache.delete(this.#cache.keys().next().value!);
    this.#cache.set(key, result);
    return result;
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
    engine
      .evaluate(job.fen, job.nodes)
      .then((result) => {
        this.#idle.push(engine);
        job.resolve(result);
        this.#next();
      })
      .catch(job.reject);
  }
}
