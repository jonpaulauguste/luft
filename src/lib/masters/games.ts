import { replay } from '../analysis/position';
import { unpackChances, unpackMoves } from './codec';
import type { PlayerId } from './players';

/** One game as it is stored. Positions in the array save repeating the names thousands of times. */
export type MasterRow = [
  id: string,
  white: string,
  black: string,
  whiteElo: number,
  blackElo: number,
  result: 'w' | 'b' | 'd',
  /** 2024-04-21, or shorter if the day isn't known. */
  date: string,
  event: string,
  round: string,
  rapid: 0 | 1,
  opening: string,
  moves: string,
  /** White's win chance after each move, or empty if the archive has none. */
  chances: string,
];

export interface MasterGame {
  id: string;
  white: string;
  black: string;
  whiteElo: number;
  blackElo: number;
  result: 'w' | 'b' | 'd';
  date: string;
  event: string;
  round: string;
  rapid: boolean;
  opening: string;
  /** Which side the player you're studying had. */
  color: 'white' | 'black';
  packed: string;
  chances: string;
}

function fromRow(row: MasterRow, name: string): MasterGame {
  const [id, white, black, whiteElo, blackElo, result, date, event, round, rapid, opening] = row;
  const color = white === name ? 'white' : 'black';
  return {
    ...{ id, white, black, whiteElo, blackElo, result, date, event, round, opening, color },
    rapid: rapid === 1,
    packed: row[11],
    chances: row[12],
  };
}

export const movesOf = (game: MasterGame) => replay(unpackMoves(game.packed));
export const chancesOf = (game: MasterGame) => unpackChances(game.chances);

export interface MasterFile {
  name: string;
  games: MasterRow[];
}

const loading = new Map<PlayerId, Promise<MasterGame[]>>();

/** A player's games, newest first. */
export function loadGames(player: PlayerId): Promise<MasterGame[]> {
  let games = loading.get(player);
  if (!games) {
    games = fetch(`masters/${player}.json`).then(async (response) => {
      if (!response.ok) throw new Error('Games unavailable');
      const file = (await response.json()) as MasterFile;
      return file.games.map((row) => fromRow(row, file.name));
    });
    games.catch(() => loading.delete(player));
    loading.set(player, games);
  }
  return games;
}
