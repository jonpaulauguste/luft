const UPSTREAM = 'https://api.chess.com/pub/player';
/** Only these two read-only endpoints are reachable, so this can't be used as an open proxy. */
const ALLOWED = /^\/[a-z0-9_-]{2,30}\/games\/(archives|\d{4}\/\d{2})$/;

/**
 * chess.com turns some browser requests away. Luft's server asks instead and says
 * plainly which app it is. Nothing from the visitor's request is passed on but the path.
 */
export async function relay(method: string | undefined, path: string): Promise<Response> {
  if (method !== 'GET' || !ALLOWED.test(path)) return new Response(null, { status: 404 });
  try {
    const upstream = await fetch(UPSTREAM + path, {
      headers: { 'user-agent': 'luft/0.3 (personal chess coach)', accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    return new Response(await upstream.arrayBuffer(), {
      status: upstream.status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
