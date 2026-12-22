import type { MasterGame } from './games';
import type { PlayerId } from './players';

/** "Sicilian Defense: Najdorf Variation" becomes "Sicilian Defense". */
export const family = (opening: string) => opening.split(/[:,]/)[0]!.trim();
export const surnameOf = (name: string) => name.split(' ').at(-1)!;
export const opponentOf = (game: MasterGame) => (game.color === 'white' ? game.black : game.white);
export function resultFor(game: MasterGame): 'win' | 'loss' | 'draw' {
  if (game.result === 'd') return 'draw';
  return (game.result === 'w') === (game.color === 'white') ? 'win' : 'loss';
}

const NONE = { opponent: '', opening: '', color: '', result: '', year: '' };

/** Kept while you're in a game, so coming back shows the same list. */
class GameFilter {
  values = $state({ ...NONE });
  limit = $state(50);
  #player: PlayerId | null = null;

  open(player: PlayerId) {
    if (this.#player === player) return;
    this.#player = player;
    this.clear();
  }
  clear() {
    this.values = { ...NONE };
    this.limit = 50;
  }
  active = $derived(Object.values(this.values).some(Boolean));

  matches = (game: MasterGame): boolean => {
    const { opponent, opening, color, result, year } = this.values;
    return (
      opponentOf(game).toLowerCase().includes(opponent.trim().toLowerCase()) &&
      (!opening || family(game.opening) === opening) &&
      (!color || game.color === color) &&
      (!result || resultFor(game) === result) &&
      (!year || game.date.startsWith(year))
    );
  };
}
export const filter = new GameFilter();
