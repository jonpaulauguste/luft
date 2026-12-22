import type { Color } from '../types';

const KEY = 'luft-openings-side';

/** The colour whose openings you were last looking at. */
class OpeningsSide {
  #color = $state<Color>(localStorage.getItem(KEY) === 'black' ? 'black' : 'white');
  get color() {
    return this.#color;
  }
  set color(color: Color) {
    this.#color = color;
    localStorage.setItem(KEY, color);
  }
}
export const openingsSide = new OpeningsSide();
