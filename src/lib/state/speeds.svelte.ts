import { TIME_CLASSES } from '../analysis/insights';
import type { Game, TimeClass } from '../types';

const KEY = 'luft-speeds';

function stored(): TimeClass[] {
  const saved = localStorage.getItem(KEY)?.split(' ') ?? [];
  const valid = TIME_CLASSES.filter((kind) => saved.includes(kind));
  return valid.length > 0 ? valid : TIME_CLASSES;
}

/** The game speeds you want to learn from. One choice, shared by every page. */
class Speeds {
  chosen = $state.raw<TimeClass[]>(stored());

  includes = (game: Game) => this.chosen.includes(game.timeClass);

  /** Turning off the last one would leave nothing to show, so that does nothing. */
  toggle(kind: TimeClass) {
    const next = TIME_CLASSES.filter((k) => (k === kind) !== this.chosen.includes(k));
    if (next.length === 0) return;
    this.chosen = next;
    localStorage.setItem(KEY, next.join(' '));
  }
}

export const speeds = new Speeds();
