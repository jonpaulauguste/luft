export interface SourceGame {
  white: string;
  black: string;
  /** Average rating of the two players. */
  elo: number;
  year: number | null;
  result: 'w' | 'd' | 'b';
  moves: string;
}

/** Everything the archive reader keeps about a game. */
export interface FullGame extends SourceGame {
  whiteId: number | null;
  blackId: number | null;
  whiteElo: number;
  blackElo: number;
  date: string | null;
  event: string;
  round: string | null;
  rapid: boolean;
  eco: string | null;
  opening: string | null;
  /** Tenths of a pawn from White's side after each move. */
  evals: number[] | null;
}

/** Magnus Carlsen's peak in 2014, the highest classical FIDE rating so far. */
const HIGHEST_HUMAN_RATING = 2882;
const ENGINES =
  /\b(stockfish|lc ?zero|leela|komodo|torch|berserk|obsidian|reckless|plentychess|caissa|houdini|ethereal|rubichess|koivisto|viridithas|integral|horsie|clover|seer|igel|dragon)\b/i;

/** Real names have a space or comma ("Carlsen, Magnus"). Online handles don't. */
const isPersonName = (name: string) => /[ ,]/.test(name) && !/\d/.test(name) && !ENGINES.test(name);

/**
 * The archive also holds computer championships and online events. Engines aren't
 * players to learn theory from, and online ratings run hundreds of points higher.
 */
export function isMasterGame(game: SourceGame): boolean {
  return game.elo <= HIGHEST_HUMAN_RATING && isPersonName(game.white) && isPersonName(game.black);
}

/** Handles "Carlsen, Magnus", "GM Magnus Carlsen", "Gukesh D" and "So, Wesley (USA)". */
export function surname(name: string): string {
  const plain = name.replace(/\([^)]*\)/g, '').trim();
  if (plain.includes(',')) return plain.split(',')[0]!.trim();
  const words = plain.replace(/^(GM|IM|FM|WGM|WIM) /, '').split(/\s+/);
  // A trailing initial means the given name comes first, as is common in India.
  return /^\w{1,2}\.?$/.test(words.at(-1)!) && words.at(-1) !== 'So' ? words[0]! : words.at(-1)!;
}

/** "Carlsen, Magnus" becomes "Magnus Carlsen". Titles, countries and stray marks go. */
export function fullName(name: string): string {
  const plain = name
    .replace(/\([^)]*\)|\*\)|^\d+\s/g, ' ')
    .replace(/^\s*(GM|IM|FM|WGM|WIM) /, '')
    .trim();
  const [family, given] = plain.split(/,\s*/);
  return (given ? `${given} ${family}` : plain).replace(/\s+/g, ' ');
}
