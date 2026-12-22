import { describe, expect, it } from 'vitest';
import { reportOn } from '../src/lib/analysis/insights';
import {
  givenAway,
  openingProgress,
  openingsToFollow,
  ratings,
  spanFor,
  startOf,
} from '../src/lib/analysis/progress';
import type { Game } from '../src/lib/types';
import { cp, makeGame } from './helpers';

const at = (date: string) => new Date(`${date}T12:00:00`).getTime() / 1000;
const day = (date: string) => new Date(`${date}T00:00:00`).getTime();
const game = (date: string, overrides: Partial<Game> = {}) =>
  makeGame('e4 e5 Nf3 Nc6', { endTime: at(date), ...overrides });
/** White loses half a queen's worth of winning chances on the given move, if any. */
const report = (played: Game, slip?: number) =>
  reportOn(played, {
    gameId: played.id,
    version: 1,
    positions: played.moves
      .concat('')
      .map((_, i) => cp(slip !== undefined && i > slip ? -400 : 0, ['a2a3'])),
  })!;

describe('progress over time', () => {
  it('starts weeks on Monday and months on the first', () => {
    // 2026-03-01 was a Sunday.
    expect(startOf(at('2026-03-01'), 'week')).toBe(day('2026-02-23'));
    expect(startOf(at('2026-03-02'), 'week')).toBe(day('2026-03-02'));
    expect(startOf(at('2026-03-31'), 'month')).toBe(day('2026-03-01'));
  });
  it('switches to months once weeks would be too many', () => {
    expect(spanFor([game('2026-01-05'), game('2026-04-01')])).toBe('week');
    expect(spanFor([game('2025-01-05'), game('2026-04-01')])).toBe('month');
    expect(spanFor([])).toBe('week');
  });
  it('takes the last rating of each period, apart for each speed', () => {
    const games = [
      game('2026-03-03', { rating: 1010, timeClass: 'rapid' }),
      game('2026-03-05', { rating: 1030, timeClass: 'rapid' }),
      game('2026-03-04', { rating: 1020, timeClass: 'rapid' }),
      game('2026-03-04', { rating: 700, timeClass: 'bullet' }),
      game('2026-03-10', { rating: 1000, timeClass: 'rapid' }),
    ];
    expect(ratings(games, 'week')).toEqual([
      {
        speed: 'rapid',
        points: [
          { start: day('2026-03-02'), value: 1030, games: 3 },
          { start: day('2026-03-09'), value: 1000, games: 1 },
        ],
      },
      { speed: 'bullet', points: [{ start: day('2026-03-02'), value: 700, games: 1 }] },
    ]);
  });
  it('averages what you give away over the games of each period', () => {
    const mine = { color: 'white' } as const;
    const reports = [report(game('2026-03-03', mine), 2), report(game('2026-03-04', mine))];
    const { loss, mistakes } = givenAway(reports, 'week');
    expect(loss).toHaveLength(1);
    expect(loss[0]!.value).toBeCloseTo(15.7, 0);
    expect(mistakes[0]).toMatchObject({ value: 0.5, games: 2 });
  });
  it('follows an opening only once you’ve played it enough', () => {
    const play = (result: Game['result'], date: string) =>
      report(game(date, { color: 'white', result, opening: 'Italian Game Classical' }));
    const four = ['01', '02', '03', '04'].map((d) => play('win', `2026-04-${d}`));
    expect(openingsToFollow(four)).toEqual([]);
    const five = [...four, play('loss', '2026-05-01')];
    const [opening] = openingsToFollow(five);
    expect(opening).toMatchObject({ name: 'Italian Game', color: 'white', games: 5 });
    const { score, after } = openingProgress(five, opening!.id, 'month');
    expect(score.map(({ value }) => value)).toEqual([100, 0]);
    expect(after[0]!.value).toBeCloseTo(50);
  });
});
