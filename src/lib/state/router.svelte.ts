export type Route =
  | { page: 'coach' | 'games' | 'openings' | 'train' | 'settings' }
  | { page: 'review'; id: string; ply: number | null };

export function parseHash(hash: string): Route {
  const [page, id, ply] = hash.replace(/^#\/?/, '').split('/');
  if (page === 'games' && id) {
    return { page: 'review', id, ply: /^\d+$/.test(ply ?? '') ? Number(ply) : null };
  }
  if (page === 'games' || page === 'openings' || page === 'train' || page === 'settings') {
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
