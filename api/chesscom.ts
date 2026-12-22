import { relay } from '../server/relay.js';

/** vercel.json sends /api/chesscom/… here, with the rest of the path as a parameter. */
export function GET(request: Request): Promise<Response> {
  return relay('GET', `/${new URL(request.url).searchParams.get('path') ?? ''}`);
}
