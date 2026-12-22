import type { Game } from '../types';

/** Games in your chosen speeds go first, then the rest. `games` is newest first. */
export function nextToAnalyze(
  games: Game[],
  done: { has(id: string): boolean },
  chosen: (game: Game) => boolean,
): Game | undefined {
  const waiting = games.filter((game) => !done.has(game.id));
  return waiting.find(chosen) ?? waiting[0];
}
