export type Color = 'white' | 'black';
export type Result = 'win' | 'loss' | 'draw';
export type TimeClass = 'bullet' | 'blitz' | 'rapid' | 'daily';

export interface Game {
  id: string;
  url: string;
  /** Unix seconds. */
  endTime: number;
  timeClass: TimeClass;
  timeControl: string;
  /** The colour you played. */
  color: Color;
  result: Result;
  /** How the game ended, in chess.com's vocabulary, e.g. "resigned". */
  ending: string;
  rating: number;
  opponent: string;
  opponentRating: number;
  opening: string;
  /** Moves in UCI notation, from the standard starting position. */
  moves: string[];
  /** Seconds left after each move. Null where chess.com gave no clock. */
  clocks: (number | null)[];
}

/** Always from White's point of view. */
export type Score = { type: 'cp'; value: number } | { type: 'mate'; value: number };

export interface Evaluation {
  score: Score;
  /** Best line in UCI notation. Empty when the game is over. */
  line: string[];
  nodes: number;
}

export interface Analysis {
  gameId: string;
  version: number;
  /** One entry per position, so one more than the number of moves. */
  positions: Evaluation[];
}
