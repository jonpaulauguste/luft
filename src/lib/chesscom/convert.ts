import { INITIAL_FEN } from 'chessops/fen';
import { parseComment, parsePgn } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import { Chess } from 'chessops/chess';
import * as v from 'valibot';
import { standardUci } from '../analysis/position';
import type { Game, Result } from '../types';
import { RawGameSchema } from './schema';

const DRAWS = new Set([
  'agreed',
  'repetition',
  'stalemate',
  'insufficient',
  '50move',
  'timevsinsufficient',
]);

function resultOf(code: string): Result {
  if (code === 'win') return 'win';
  return DRAWS.has(code) ? 'draw' : 'loss';
}

/** ".../openings/Modern-Defense-3.Nc3-Bg7" becomes "Modern Defense". */
export function openingName(ecoUrl: string | undefined): string {
  const slug = ecoUrl?.split('/openings/')[1] ?? '';
  return (
    slug
      .replace(/(-with-\d|[-.]*\d+\.).*$/, '')
      .replaceAll('-', ' ')
      .trim() || 'Unknown opening'
  );
}

/** Turns one chess.com game into ours, or null if it isn't a usable standard game. */
export function convertGame(raw: unknown, username: string): Game | null {
  const parsed = v.safeParse(RawGameSchema, raw);
  if (!parsed.success) return null;
  const game = parsed.output;
  if (game.initial_setup && game.initial_setup !== INITIAL_FEN) return null;

  const color = game.white.username.toLowerCase() === username ? 'white' : 'black';
  const you = game[color];
  const opponent = game[color === 'white' ? 'black' : 'white'];
  if (you.username.toLowerCase() !== username) return null;

  const pgn = parsePgn(game.pgn)[0];
  if (!pgn) return null;
  const position = Chess.default();
  const moves: string[] = [];
  const clocks: (number | null)[] = [];
  for (const node of pgn.moves.mainline()) {
    const move = parseSan(position, node.san);
    if (!move) return null;
    moves.push(standardUci(position, move));
    position.play(move);
    clocks.push(parseComment(node.comments?.join(' ') ?? '').clock ?? null);
  }
  if (moves.length === 0) return null;

  return {
    id: game.uuid,
    url: game.url,
    endTime: game.end_time,
    timeClass: game.time_class,
    timeControl: game.time_control,
    color,
    result: resultOf(you.result),
    ending: you.result === 'win' ? opponent.result : you.result,
    rating: you.rating,
    opponent: opponent.username,
    opponentRating: opponent.rating,
    opening: openingName(game.eco),
    moves,
    clocks,
  };
}
