import { describe, expect, it } from 'vitest';
import { hasteOf, secondsSpent, wasHasty } from '../src/lib/analysis/clock';
import { reportOn, type GameReport } from '../src/lib/analysis/insights';
import { habitOf, momentsToJudge, tally } from '../src/lib/coach/stop';
import type { Game } from '../src/lib/types';
import { cp, makeGame } from './helpers';

const SANS = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6 Nbd2 Re8';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Level throughout, except that White's move at `slip` gives away a lot. */
function report(n: number, slip: number | null, overrides: Partial<Game> = {}): GameReport {
  const game = makeGame(SANS, { id: uuid(n), ...overrides });
  const positions = Array.from({ length: game.moves.length + 1 }, (_, i) =>
    cp(slip !== null && i > slip ? -300 : 0, ['a2a3']),
  );
  return reportOn(game, { gameId: game.id, version: 1, positions })!;
}
const reports = Array.from({ length: 30 }, (_, i) => report(i, i % 2 ? 14 : null));

/** Repeatable, and different for every seed. */
function dice(seed: number) {
  let state = seed + 1;
  return () => (state = (state * 48271) % 2147483647) / 2147483647;
}

describe('moves to judge', () => {
  it('mixes good and bad without repeats, only yours', () => {
    let bad = 0;
    for (let seed = 0; seed < 200; seed++) {
      const moments = momentsToJudge(reports, new Set(), 10, dice(seed));
      expect(moments).toHaveLength(10);
      expect(new Set(moments.map(({ id }) => id)).size).toBe(10);
      expect(moments.every(({ move }) => move.color === 'white')).toBe(true);
      for (const moment of moments) expect(moment.move.loss >= 10).toBe(moment.bad);
      bad += moments.filter((moment) => moment.bad).length;
    }
    expect(bad / 2000).toBeGreaterThan(0.4);
    expect(bad / 2000).toBeLessThan(0.6);
  });
  it('leaves out moves you have seen, and gives up when too few are left', () => {
    const first = momentsToJudge(reports, new Set(), 10, dice(1));
    const seen = new Set(first.map(({ id }) => id));
    const second = momentsToJudge(reports, seen, 10, dice(1));
    expect(second.some(({ id }) => seen.has(id))).toBe(false);
    expect(momentsToJudge(reports.slice(0, 2), new Set())).toEqual([]);
    expect(momentsToJudge([], new Set())).toEqual([]);
  });
  it('says which way you err', () => {
    const answer = (bad: boolean, stopped: boolean) => ({ bad, stopped });
    const score = tally([answer(true, true), answer(true, false), answer(false, true)]);
    expect(score).toEqual({ bad: 2, caught: 1, good: 1, doubted: 1 });
    expect(habitOf({ bad: 5, caught: 5, good: 5, doubted: 0 })).toContain('told every move apart');
    expect(habitOf({ bad: 5, caught: 1, good: 5, doubted: 0 })).toContain('let too much through');
    expect(habitOf({ bad: 5, caught: 5, good: 5, doubted: 4 })).toContain('danger where there is');
    expect(habitOf({ bad: 5, caught: 1, good: 5, doubted: 4 })).toContain('look alike');
  });
});

describe('time spent', () => {
  // White has 9:50, 9:45, 9:44 and so on.
  const clocks = SANS.split(' ').map((_, i) => 590 - i);
  it('counts the increment, and the first move from the starting time', () => {
    const game = makeGame(SANS, { timeControl: '600+5', clocks });
    expect(secondsSpent(game, 0)).toBe(15);
    expect(secondsSpent(game, 2)).toBe(7);
    expect(secondsSpent({ ...game, timeControl: '1/86400' }, 2)).toBeNull();
    expect(secondsSpent({ ...game, clocks: clocks.map(() => null) }, 2)).toBeNull();
  });
  it('calls a move hasty only with plenty of time left', () => {
    expect(wasHasty(makeGame(SANS, { clocks }), 4)).toBe(true);
    expect(wasHasty(makeGame(SANS, { clocks: clocks.map((clock) => clock - 400) }), 4)).toBe(false);
  });
  it('adds up what haste costs', () => {
    const quick = Array.from({ length: 6 }, (_, i) => report(i, 14, { clocks }));
    const haste = hasteOf(quick)!;
    expect(haste.known).toBe(6);
    expect(haste.hasty).toHaveLength(6);
    expect(haste.lossPerGame).toBeCloseTo(25.1, 0);
    expect(hasteOf(quick.slice(0, 2))).toBeNull();
  });
});
