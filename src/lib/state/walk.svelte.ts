import type { Explorer } from './explorer.svelte';

/** Steps through the moves behind the position on the board, and through any you try from there. */
export class Walk {
  #last: () => number;
  #explorer: () => Explorer;
  /** Null for the latest position, so new moves show up unless you're looking back. */
  #seen = $state<number | null>(null);

  /** The explorer comes as a function, because it needs to know the position first. */
  constructor(last: () => number, explorer: () => Explorer) {
    this.#last = last;
    this.#explorer = explorer;
  }

  /** How many moves have been played in the position you're looking at. */
  ply = $derived.by(() => Math.min(this.#seen ?? Infinity, this.#last()));
  back = $derived.by(() => this.ply < this.#last());
  canStepBack = $derived.by(() => this.ply > 0 || this.#explorer().line.at > 0);
  canStepForward = $derived.by(() => {
    const { line } = this.#explorer();
    return line.moves.length > 0 ? line.at < line.moves.length : this.back;
  });

  stepBack = () => {
    if (this.#explorer().line.at > 0) this.#explorer().step(-1);
    else if (this.ply > 0) this.#seen = this.ply - 1;
  };
  stepForward = () => {
    if (this.#explorer().exploring) this.#explorer().step(1);
    else if (this.back) this.to(this.ply + 1);
  };
  to(ply: number) {
    this.#seen = ply < this.#last() ? ply : null;
  }
  toLatest() {
    this.#seen = null;
  }
}
