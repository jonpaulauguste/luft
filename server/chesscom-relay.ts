import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';

const UPSTREAM = 'https://api.chess.com/pub/player';
/** Only these two read-only endpoints are reachable, so this can't be used as an open proxy. */
const ALLOWED = /^\/[a-z0-9_-]{2,30}\/games\/(archives|\d{4}\/\d{2})$/;

/**
 * chess.com turns some browser requests away. The local server asks instead and says
 * plainly which app it is. Nothing from the visitor's request is passed on but the path.
 */
async function relay(request: IncomingMessage, response: ServerResponse) {
  const path = request.url ?? '';
  if (request.method !== 'GET' || !ALLOWED.test(path)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const upstream = await fetch(UPSTREAM + path, {
      headers: { 'user-agent': 'luft/0.1 (personal chess coach)', accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    const body = Buffer.from(await upstream.arrayBuffer());
    response
      .writeHead(upstream.status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      })
      .end(body);
  } catch {
    response.writeHead(502).end();
  }
}

export function chessComRelay(): Plugin {
  return {
    name: 'luft:chesscom-relay',
    configureServer: ({ middlewares }) => void middlewares.use('/api/chesscom', relay),
    configurePreviewServer: ({ middlewares }) => void middlewares.use('/api/chesscom', relay),
  };
}
