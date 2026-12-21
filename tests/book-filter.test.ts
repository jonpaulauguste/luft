import { expect, it } from 'vitest';
import { isMasterGame, surname } from '../scripts/book-filter';

const game = (white: string, black = 'Caruana, Fabiano', elo = 2800) =>
  isMasterGame({ white, black, elo, year: 2024, result: 'd', moves: 'e2e4' });

it('keeps people playing over the board', () => {
  expect(game('Carlsen, Magnus')).toBe(true);
  expect(game('GM Wesley So')).toBe(true);
});
it('drops engines, online handles and online ratings', () => {
  expect(game('LCZero 0.33-dev')).toBe(false);
  expect(game('Caruana, Fabiano', 'Komodo Dragon')).toBe(false);
  expect(game('DrNykterstein')).toBe(false);
  expect(game('Carlsen, Magnus', 'Nakamura, Hikaru', 3250)).toBe(false);
});
it('shortens names', () => {
  const names = ['Carlsen, Magnus', 'GM Wesley So', 'Gukesh D', 'So, Wesley (USA)'];
  expect(names.map(surname)).toEqual(['Carlsen', 'So', 'Gukesh', 'So']);
});
