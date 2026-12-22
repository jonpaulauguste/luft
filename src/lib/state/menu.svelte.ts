const KEY = 'luft-menu';

/** Whether the side menu stays open, instead of folding to a strip of icons. */
class Menu {
  #pinned = $state(localStorage.getItem(KEY) === 'open');
  get pinned() {
    return this.#pinned;
  }
  set pinned(pinned: boolean) {
    this.#pinned = pinned;
    localStorage.setItem(KEY, pinned ? 'open' : 'folded');
  }
}
export const menu = new Menu();
