import type { Game } from '../types';
import { fetchMonth, fetchMonths, type Month } from './client';
import { convertGame } from './convert';

export const PAGE_SIZE = 100;

const monthIndex = ({ year, month }: Month) => year * 12 + month - 1;
const monthIndexOf = (endTime: number) => {
  const date = new Date(endTime * 1000);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
};

async function loadMonth(username: string, month: Month): Promise<Game[]> {
  const raw = await fetchMonth(username, month);
  return raw
    .map((game) => convertGame(game, username))
    .filter((game) => game !== null)
    .sort((a, b) => b.endTime - a.endTime);
}

/** Every game finished after `after`. Requests run one at a time, as chess.com asks. */
export async function fetchNewer(username: string, after: number): Promise<Game[]> {
  const found: Game[] = [];
  for (const month of await fetchMonths(username)) {
    if (monthIndex(month) < monthIndexOf(after)) break;
    found.push(...(await loadMonth(username, month)).filter((game) => game.endTime > after));
  }
  return found;
}

/** Up to one page of games finished before `before`, newest first. */
export async function fetchOlder(username: string, before = Infinity): Promise<Game[]> {
  const found: Game[] = [];
  for (const month of await fetchMonths(username)) {
    if (before !== Infinity && monthIndex(month) > monthIndexOf(before)) continue;
    found.push(...(await loadMonth(username, month)).filter((game) => game.endTime < before));
    if (found.length >= PAGE_SIZE) break;
  }
  return found.slice(0, PAGE_SIZE);
}
