const UPSTREAM = 'https://api.chess.com/pub/player';
/** Only these two read-only endpoints are reachable, so this can't be used as an open proxy. */
const ALLOWED = /^\/[a-z0-9_-]{2,30}\/games\/(?:archives|(\d{4})\/(\d{2}))$/;

const MINUTE = 60;
const DAY = 86_400;

/**
 * How many seconds an answer can be shared for. A finished month hardly changes, so one
 * request to chess.com serves everyone. The first day after it still gets late arrivals.
 */
export function sharedFor(path: string, now = new Date()): number {
  const [, year, month] = ALLOWED.exec(path) ?? [];
  if (!year) return MINUTE;
  const settled = Date.UTC(Number(year), Number(month)) + DAY * 1000;
  return settled <= now.getTime() ? DAY : MINUTE;
}

/**
 * chess.com turns some browser requests away. Luft's server asks instead and says
 * plainly which app it is. Nothing from the visitor's request is passed on but the path.
 */
export async function relay(method: string | undefined, path: string): Promise<Response> {
  if (method !== 'GET' || !ALLOWED.test(path)) return new Response(null, { status: 404 });
  try {
    const upstream = await fetch(UPSTREAM + path, {
      headers: { 'user-agent': 'luft/0.6 (chess coach)', accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
    // Passed on as it arrives, since a busy month is larger than Vercel lets us send at once.
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        // For Vercel's cache only. Browsers always ask again.
        'cache-control': upstream.ok
          ? `public, max-age=0, s-maxage=${sharedFor(path)}`
          : 'no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 502 });
  }
}
