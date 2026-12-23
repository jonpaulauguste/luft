import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMonths, normalizeUsername } from '../src/lib/chesscom/client';
import { convertGame, openingName } from '../src/lib/chesscom/convert';
import { fetchNewer, fetchOlder, newerThan } from '../src/lib/chesscom/sync';

const at = (date: string) => Date.parse(`${date}T12:00:00Z`) / 1000;
let serial = 0;
function rawGame(date: string, overrides: object = {}) {
  const id = String(++serial).padStart(12, '0');
  return {
    uuid: `00000000-0000-4000-8000-${id}`,
    url: `https://www.chess.com/game/live/${serial}`,
    pgn: '[Event "Live Chess"]\n\n1. e4 {[%clk 0:09:58.1]} 1... e5 {[%clk 0:09:55]} 2. Nf3 {[%clk 0:09:50]} 1-0\n',
    end_time: at(date),
    time_control: '600',
    time_class: 'rapid',
    rules: 'chess',
    eco: 'https://www.chess.com/openings/Kings-Pawn-Opening-1...e5-2.Nf3',
    white: { username: 'Sample', rating: 1200, result: 'win' },
    black: { username: 'other', rating: 1190, result: 'resigned' },
    ...overrides,
  };
}

function serve(months: Record<string, unknown[]>) {
  let open = 0;
  const mock = vi.fn(async (url: string) => {
    expect(++open, 'requests must not overlap').toBe(1);
    await Promise.resolve();
    open--;
    const key = /games\/(.+)$/.exec(url)![1]!;
    return Response.json(
      key === 'archives'
        ? { archives: Object.keys(months).map((m) => `https://x/player/sample/games/${m}`) }
        : { games: months[key] },
    );
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('converting games', () => {
  it('keeps moves, clocks and the result from your side', () => {
    const game = rawGame('2026-01-05');
    expect(convertGame(game, 'sample')).toMatchObject({
      color: 'white',
      result: 'win',
      ending: 'resigned',
      opponent: 'other',
      opening: 'Kings Pawn Opening',
      moves: ['e2e4', 'e7e5', 'g1f3'],
      clocks: [598.1, 595, 590],
    });
    expect(convertGame(game, 'other')).toMatchObject({ color: 'black', result: 'loss' });
  });
  it('skips variants, odd setups, broken data and other people’s games', () => {
    expect(convertGame(rawGame('2026-01-05', { rules: 'chess960' }), 'sample')).toBeNull();
    const setup = { initial_setup: '4k3/8/8/8/8/8/8/4K2R w K - 0 1' };
    expect(convertGame(rawGame('2026-01-05', setup), 'sample')).toBeNull();
    expect(convertGame(rawGame('2026-01-05', { pgn: '1. e5' }), 'sample')).toBeNull();
    expect(convertGame(rawGame('2026-01-05', { url: 'javascript:alert(1)' }), 'sample')).toBeNull();
    expect(convertGame({}, 'sample')).toBeNull();
    expect(convertGame(rawGame('2026-01-05'), 'stranger')).toBeNull();
  });
  it('reads opening names', () => {
    expect(openingName('https://www.chess.com/openings/Modern-Defense-3.Nc3-Bg7')).toBe(
      'Modern Defense',
    );
    expect(openingName('https://www.chess.com/openings/Modern-Defense-with-1-e4')).toBe(
      'Modern Defense',
    );
    expect(openingName('https://www.chess.com/openings/Closed-Sicilian-Variation...5.d3')).toBe(
      'Closed Sicilian Variation',
    );
    expect(openingName(undefined)).toBe('Unknown opening');
  });
});

describe('talking to chess.com', () => {
  it('only accepts possible usernames', () => {
    expect(normalizeUsername('  Sample_1 ')).toBe('sample_1');
    expect(() => normalizeUsername('../admin')).toThrow('invalid-name');
  });
  it('explains failures', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 404 })),
    );
    await expect(fetchMonths('nobody')).rejects.toMatchObject({ kind: 'not-found' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError())),
    );
    await expect(fetchMonths('nobody')).rejects.toMatchObject({ kind: 'unreachable' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ nope: 1 })),
    );
    await expect(fetchMonths('nobody')).rejects.toMatchObject({ kind: 'unexpected' });
  });
  it('waits and retries when asked to slow down', async () => {
    vi.useFakeTimers();
    const mock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValue(Response.json({ archives: [] }));
    vi.stubGlobal('fetch', mock);
    const result = fetchMonths('sample');
    await vi.runAllTimersAsync();
    expect(await result).toEqual([]);
    expect(mock).toHaveBeenCalledTimes(2);
  });
});

describe('syncing', () => {
  it('fetches newer games without rereading old months', async () => {
    const mock = serve({
      '2025/12': [rawGame('2025-12-01')],
      '2026/01': [rawGame('2026-01-03'), rawGame('2026-01-20')],
      '2026/02': [rawGame('2026-02-02')],
    });
    const games = await fetchNewer('sample', at('2026-01-03'));
    expect(games.map((g) => g.endTime)).toEqual([at('2026-02-02'), at('2026-01-20')]);
    expect(mock).toHaveBeenCalledTimes(3);
  });
  it('looks back a few days for games that arrive late, but never past the oldest', () => {
    expect(newerThan(at('2026-02-10'), at('2026-01-01'))).toBe(at('2026-02-07'));
    expect(newerThan(at('2026-02-10'), at('2026-02-09'))).toBe(at('2026-02-09'));
  });
  it('stops after one page and carries on from there', async () => {
    const many = Array.from({ length: 130 }, (_, i) =>
      rawGame('2026-02-02', { end_time: at('2026-02-02') + i }),
    );
    serve({ '2026/01': [rawGame('2026-01-03')], '2026/02': many });
    const first = await fetchOlder('sample');
    expect(first.games).toHaveLength(100);
    expect(first.reachedStart).toBe(false);
    const rest = await fetchOlder('sample', first.games.at(-1)!.endTime);
    expect(rest.games).toHaveLength(31);
    expect(rest.reachedStart).toBe(true);
  });
  it('looks past other speeds until a page of the wanted ones is found', async () => {
    const many = (month: string, count: number, time_class: string) =>
      Array.from({ length: count }, (_, i) =>
        rawGame(month, { end_time: at(month) + i, time_class }),
      );
    serve({
      '2025/12': many('2025-12-02', 60, 'rapid'),
      '2026/01': many('2026-01-02', 150, 'bullet'),
      '2026/02': many('2026-02-02', 60, 'rapid'),
    });
    const { games, reachedStart } = await fetchOlder(
      'sample',
      Infinity,
      (game) => game.timeClass === 'rapid',
    );
    expect(games.filter((game) => game.timeClass === 'rapid')).toHaveLength(100);
    // The ones in between are kept, so turning bullet on later leaves no gap.
    expect(games.filter((game) => game.timeClass === 'bullet')).toHaveLength(150);
    expect(reachedStart).toBe(false);
  });
});
