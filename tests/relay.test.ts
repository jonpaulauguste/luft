import { afterEach, expect, it, vi } from 'vitest';
import { relay, sharedFor } from '../server/relay';

afterEach(() => vi.unstubAllGlobals());
const answer = (status: number) => {
  const fetch = vi.fn(() => Promise.resolve(new Response('{}', { status })));
  vi.stubGlobal('fetch', fetch);
  return fetch;
};

it('only reaches the two endpoints Luft needs', async () => {
  const fetch = answer(200);
  for (const path of [
    '/sample',
    '/sample/stats',
    '/../sample/games/archives',
    '/a b/games/archives',
  ])
    expect((await relay('GET', path)).status).toBe(404);
  expect((await relay('POST', '/sample/games/archives')).status).toBe(404);
  expect(fetch).not.toHaveBeenCalled();
  expect((await relay('GET', '/sample/games/2026/01')).status).toBe(200);
});

it('shares a finished month for longer than the current one', () => {
  const now = new Date('2026-02-01T12:00:00Z');
  expect(sharedFor('/sample/games/archives', now)).toBe(60);
  expect(sharedFor('/sample/games/2026/02', now)).toBe(60);
  // Games that ended just before midnight can still arrive.
  expect(sharedFor('/sample/games/2026/01', now)).toBe(60);
  expect(sharedFor('/sample/games/2025/12', now)).toBe(86_400);
});

it('never shares a failure', async () => {
  answer(429);
  const busy = await relay('GET', '/sample/games/archives');
  expect([busy.status, busy.headers.get('cache-control')]).toEqual([429, 'no-store']);
  answer(200);
  const fine = await relay('GET', '/sample/games/archives');
  expect(fine.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=60');
});
