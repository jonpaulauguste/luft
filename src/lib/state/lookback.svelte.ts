import { onDestroy } from 'svelte';
import { analyzeGame } from '../analysis/analyze';
import { EnginePool } from '../engine/pool';
import type { Analysis } from '../types';

/** Has the engine look back at the moves you just practised. */
export class Lookback {
  analysis = $state.raw<Analysis | null>(null);
  failed = $state(false);
  #pool: EnginePool | null = null;

  constructor() {
    onDestroy(() => this.clear());
  }

  async run(moves: string[]) {
    this.clear();
    const pool = (this.#pool = new EnginePool());
    try {
      const analysis = await analyzeGame({ id: 'practice', moves }, pool);
      if (this.#pool === pool) this.analysis = analysis;
    } catch {
      if (this.#pool === pool) this.failed = true;
    } finally {
      pool.stop();
      if (this.#pool === pool) this.#pool = null;
    }
  }

  clear() {
    this.#pool?.stop();
    this.#pool = null;
    this.analysis = null;
    this.failed = false;
  }
}
