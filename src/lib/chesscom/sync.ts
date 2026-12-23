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

const LATE = 3 * 86_400;

/**
 * Where to start looking for new games. chess.com can list a game after ones that finished later,
 * so this goes back a few days, but not past `oldest`, where loading older games carries on.
 */
export const newerThan = (newest: number, oldest: number) => Math.max(newest - LATE, oldest);

/** Every game finished after `after`. Requests run one at a time, as chess.com asks. */
export async function fetchNewer(username: string, after: number): Promise<Game[]> {
  const found: Game[] = [];
  for (const month of await fetchMonths(username)) {
    if (monthIndex(month) < monthIndexOf(after)) break;
    found.push(...(await loadMonth(username, month)).filter((game) => game.endTime > after));
  }
  return found;
}

/** Stop here even if few games matched, so one request can't pull in a whole career. */
const MOST_GAMES = 2_000;

export interface OlderGames {
  games: Game[];
  /** True when there is nothing older left to fetch. */
  reachedStart: boolean;
}

/**
 * Games finished before `before`, newest first, until one page of them is `wanted`.
 * The unwanted ones in between are returned too, so no gaps are left behind.
 */
export async function fetchOlder(
  username: string,
  before = Infinity,
  wanted: (game: Game) => boolean = () => true,
): Promise<OlderGames> {
  const games: Game[] = [];
  let matched = 0;
  for (const month of await fetchMonths(username)) {
    if (before !== Infinity && monthIndex(month) > monthIndexOf(before)) continue;
    for (const game of await loadMonth(username, month)) {
      if (game.endTime >= before) continue;
      if (matched >= PAGE_SIZE) return { games, reachedStart: false };
      games.push(game);
      if (wanted(game)) matched++;
    }
    if (games.length >= MOST_GAMES) return { games, reachedStart: false };
  }
  return { games, reachedStart: true };
}
