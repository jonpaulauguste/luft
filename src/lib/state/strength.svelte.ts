import { STRENGTH, strengthFor } from '../engine/opponent';
import { app } from './app.svelte';

const KEY = 'luft-strength';

/** How strong the board plays once it's past what strong players usually do. */
class Strength {
  #chosen = $state(Number(localStorage.getItem(KEY)) || null);
  /** Starts from your rating until you choose. */
  value = $derived.by(() => strengthFor(this.#chosen ?? app.games[0]?.rating));
  set(strength: number) {
    this.#chosen = Math.min(STRENGTH.max, Math.max(STRENGTH.min, strength));
    localStorage.setItem(KEY, String(this.#chosen));
  }
}
export const strength = new Strength();
