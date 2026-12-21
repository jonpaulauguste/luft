import { describe, expect, it } from 'vitest';
import { MasterBook } from '../src/lib/book/book';
import { positionKey } from '../src/lib/book/key';
import {
  findDepartures,
  findPriorities,
  openingFamily,
  reportOn,
  summarizeOpenings,
  trend,
  type GameReport,
} from '../src/lib/analysis/insights';
import { replay } from '../src/lib/analysis/position';
import { nextCard, trainingQueue } from '../src/lib/coach/training';
import { parseBackup } from '../src/lib/db/backup';
import type { Evaluation, Game } from '../src/lib/types';
import { cp, makeGame, uciMoves } from './helpers';

const SANS = 'e4 e5 Nf3 Nc6 Bc4 Nf6';
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A report where White's third move, Bc4, costs roughly the given number of centipawns. */
function report(n: number, cost: number, overrides: Partial<Game> = {}): GameReport {
  const game = makeGame(SANS, { id: uuid(n), endTime: n, ...overrides });
  const positions: Evaluation[] = [0, 0, 0, 0, 0, -cost, -cost].map((v) => cp(v, ['a2a3']));
  return reportOn(game, { gameId: game.id, version: 1, positions })!;
}

describe('priorities', () => {
  it('reports a repeated pattern with your cost and your opponents’', () => {
    const reports = Array.from({ length: 6 }, (_, i) => report(i, 300));
    const [top, ...others] = findPriorities(reports);
    expect(top).toMatchObject({ theme: 'opening', games: 6, theirLoss: 0 });
    expect(top!.yourLoss).toBeCloseTo(25.1, 0);
    expect(others).toEqual([]);
  });
  it('stays quiet when there is too little evidence', () => {
    expect(findPriorities([1, 2, 3, 4].map((n) => report(n, 300)))).toEqual([]);
    expect(findPriorities([])).toEqual([]);
  });
  it('compares older and newer games', () => {
    expect(trend([report(1, 300)])).toBeNull();
    const reports = Array.from({ length: 20 }, (_, i) => report(i, i < 10 ? 300 : 0));
    const change = trend(reports)!;
    expect(change.newer).toBe(0);
    expect(change.older).toBeGreaterThan(20);
  });
});

describe('openings', () => {
  const { fens } = replay(uciMoves(SANS))!;
  const book = new MasterBook({
    meta: { games: 10, scanned: 100, positions: 5, from: 2020, to: 2026 },
    positions: {
      [positionKey(fens[0]!)]: [['e2e4', 5, 3, 2, 'A–B, 2024']],
      [positionKey(fens[1]!)]: [['e7e5', 5, 3, 2, 'A–B, 2024']],
      [positionKey(fens[2]!)]: [['g1f3', 5, 3, 2, 'A–B, 2024']],
      [positionKey(fens[3]!)]: [['b8c6', 5, 3, 2, 'A–B, 2024']],
      [positionKey(fens[4]!)]: [['f1b5', 5, 3, 2, 'A–B, 2024']],
    },
  });

  it('finds where you left master play and what they do instead', () => {
    const [spot, ...rest] = findDepartures([report(1, 100), report(2, 300)], book);
    expect(rest).toEqual([]);
    expect(spot).toMatchObject({ played: 'Bc4', path: '1. e4 e5 2. Nf3 Nc6' });
    expect(spot!.games).toHaveLength(2);
    expect(spot!.masters[0]).toMatchObject({ san: 'Bb5', games: 10 });
  });
  it('does not blame you when your opponent leaves first', () => {
    expect(findDepartures([report(1, 0, { color: 'black' })], book)).toEqual([]);
  });
  it('gives transpositions the same key', () => {
    const one = replay(uciMoves('d4 d5 c4 e6 Nc3 Nf6'))!.fens.at(-1)!;
    const two = replay(uciMoves('c4 e6 Nc3 d5 d4 Nf6'))!.fens.at(-1)!;
    expect(positionKey(one)).toBe(positionKey(two));
    expect(positionKey(one)).not.toBe(positionKey(fens[0]!));
  });
  it('groups variations and scores them', () => {
    expect(openingFamily('Caro Kann Defense Exchange Variation')).toBe('Caro Kann Defense');
    const [summary] = summarizeOpenings([
      report(1, 0),
      report(2, 0, { result: 'draw', opening: 'Italian Game Two Knights' }),
    ]);
    expect(summary).toMatchObject({ name: 'Italian Game', games: 2, score: 75, afterOpening: 50 });
  });
});

describe('training', () => {
  it('spaces out solved positions and brings failed ones back soon', () => {
    const one = nextCard('a', undefined, true, 0);
    const two = nextCard('a', one, true, 0);
    expect(two.due).toBeGreaterThan(one.due);
    expect(nextCard('a', two, false, 0)).toMatchObject({ streak: 0, due: 600_000 });
  });
  it('puts due reviews first and hides ones that are not due', () => {
    const reports = [report(1, 300), report(2, 500), report(3, 400)];
    const id = (n: number) => reports[n]!.yours[0]!.id;
    const cards = new Map([
      [id(0), { id: id(0), streak: 1, due: 50 }],
      [id(1), { id: id(1), streak: 1, due: 500 }],
    ]);
    expect(trainingQueue(reports, cards, 100).map((m) => m.id)).toEqual([id(0), id(2)]);
  });
});

describe('backups', () => {
  const game = makeGame(SANS);
  const backup = {
    app: 'luft',
    format: 1,
    username: 'sample',
    games: [game],
    analyses: [
      { gameId: game.id, version: 1, positions: game.moves.map(() => cp(0)).concat(cp(0)) },
    ],
    cards: [{ id: `${game.id}:4`, streak: 1, due: 5 }],
  };
  it('reads back what it wrote', () => {
    expect(parseBackup(JSON.stringify(backup))).toEqual(backup);
  });
  it('rejects damaged or hostile files', () => {
    const damage = (changes: object) => parseBackup(JSON.stringify({ ...backup, ...changes }));
    expect(parseBackup('not json')).toBeNull();
    expect(damage({ format: 2 })).toBeNull();
    expect(damage({ games: [{ ...game, url: 'javascript:alert(1)' }] })).toBeNull();
    expect(damage({ games: [{ ...game, moves: ['e2e5'], clocks: [null] }] })).toBeNull();
    expect(damage({ analyses: [{ ...backup.analyses[0], positions: [] }] })).toBeNull();
  });
});
