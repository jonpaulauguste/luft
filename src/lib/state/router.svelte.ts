import { PLAYERS, type PlayerId } from '../masters/players';

export type Route =
  | { page: 'coach' | 'games' | 'progress' | 'settings' | 'privacy' }
  | { page: 'train'; what: 'mistakes' | 'stop' | 'openings' | 'free' }
  | { page: 'review'; id: string; ply: number | null }
  | { page: 'openings'; lesson: string | null; mode: 'learn' | 'play' }
  | { page: 'masters'; player: PlayerId | null; game: string | null };

export function parseHash(hash: string): Route {
  const [page, id, extra] = hash.replace(/^#\/?/, '').split('/');
  if (page === 'games' && id) {
    return { page: 'review', id, ply: /^\d+$/.test(extra ?? '') ? Number(extra) : null };
  }
  if (page === 'openings') {
    return { page, lesson: id || null, mode: extra === 'play' ? 'play' : 'learn' };
  }
  if (page === 'masters') {
    const player = PLAYERS.find((known) => known.id === id)?.id ?? null;
    return { page, player, game: (player && extra) || null };
  }
  if (page === 'train') {
    return { page, what: id === 'stop' || id === 'openings' || id === 'free' ? id : 'mistakes' };
  }
  if (page === 'games' || page === 'progress' || page === 'settings' || page === 'privacy') {
    return { page };
  }
  return { page: 'coach' };
}

class Router {
  route = $state.raw<Route>(parseHash(location.hash));

  constructor() {
    addEventListener('hashchange', () => {
      this.route = parseHash(location.hash);
      scrollTo(0, 0);
    });
  }
}

export const router = new Router();
