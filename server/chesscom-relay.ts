import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { relay } from './relay.ts';

async function handle(request: IncomingMessage, response: ServerResponse) {
  const answer = await relay(request.method, request.url ?? '');
  response
    .writeHead(answer.status, Object.fromEntries(answer.headers))
    .end(Buffer.from(await answer.arrayBuffer()));
}

/** Serves the relay on your own computer. On Vercel, api/chesscom.ts does the same. */
export function chessComRelay(): Plugin {
  return {
    name: 'luft:chesscom-relay',
    configureServer: ({ middlewares }) => void middlewares.use('/api/chesscom', handle),
    configurePreviewServer: ({ middlewares }) => void middlewares.use('/api/chesscom', handle),
  };
}
