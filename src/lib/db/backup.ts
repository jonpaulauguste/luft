import * as v from 'valibot';
import { replay } from '../analysis/position';

const Uci = v.pipe(v.string(), v.regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/));
const Text = v.pipe(v.string(), v.maxLength(200));

export const UsernameSchema = v.pipe(v.string(), v.regex(/^[a-z0-9_-]{2,30}$/));
export const GameSchema = v.pipe(
  v.object({
    id: v.pipe(v.string(), v.uuid()),
    url: v.pipe(v.string(), v.startsWith('https://www.chess.com/')),
    endTime: v.number(),
    timeClass: v.picklist(['bullet', 'blitz', 'rapid', 'daily']),
    timeControl: Text,
    color: v.picklist(['white', 'black']),
    result: v.picklist(['win', 'loss', 'draw']),
    ending: Text,
    rating: v.number(),
    opponent: Text,
    opponentRating: v.number(),
    opening: Text,
    moves: v.array(Uci),
    clocks: v.array(v.nullable(v.number())),
  }),
  v.check((game) => game.moves.length === game.clocks.length && replay(game.moves) !== null),
);

export const AnalysisSchema = v.object({
  gameId: v.pipe(v.string(), v.uuid()),
  version: v.number(),
  positions: v.array(
    v.object({
      score: v.object({ type: v.picklist(['cp', 'mate']), value: v.number() }),
      line: v.array(Uci),
      nodes: v.number(),
    }),
  ),
});

export const CardSchema = v.object({
  id: v.pipe(v.string(), v.maxLength(60)),
  streak: v.pipe(v.number(), v.integer(), v.minValue(0)),
  due: v.number(),
});

export const ChoiceSchema = v.object({
  id: v.pipe(v.string(), v.maxLength(60), v.regex(/^[a-z0-9-]+\/(white|black)$/)),
  kept: v.boolean(),
  changed: v.number(),
});

const BackupSchema = v.pipe(
  v.object({
    app: v.literal('luft'),
    format: v.literal(1),
    username: UsernameSchema,
    games: v.array(GameSchema),
    analyses: v.array(AnalysisSchema),
    cards: v.array(CardSchema),
    // Backups from before 0.4 don't have it.
    repertoire: v.optional(v.array(ChoiceSchema), []),
  }),
  v.check((backup) => {
    const moves = new Map(backup.games.map((game) => [game.id, game.moves.length]));
    return backup.analyses.every((a) => a.positions.length === (moves.get(a.gameId) ?? -2) + 1);
  }),
);
export type Backup = v.InferOutput<typeof BackupSchema>;

/** Returns null if the text isn't a complete, valid Luft backup. */
export function parseBackup(text: string): Backup | null {
  try {
    const parsed = v.safeParse(BackupSchema, JSON.parse(text));
    return parsed.success ? parsed.output : null;
  } catch {
    return null;
  }
}
