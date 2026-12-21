import * as v from 'valibot';

export const ArchivesSchema = v.object({ archives: v.array(v.string()) });

const PlayerSchema = v.object({
  username: v.string(),
  rating: v.number(),
  result: v.string(),
});

export const RawGameSchema = v.object({
  uuid: v.pipe(v.string(), v.uuid()),
  url: v.pipe(v.string(), v.startsWith('https://www.chess.com/')),
  pgn: v.string(),
  end_time: v.number(),
  time_control: v.string(),
  time_class: v.picklist(['bullet', 'blitz', 'rapid', 'daily']),
  rules: v.literal('chess'),
  initial_setup: v.optional(v.string()),
  eco: v.optional(v.string()),
  white: PlayerSchema,
  black: PlayerSchema,
});
export type RawGame = v.InferOutput<typeof RawGameSchema>;

/** Games are checked one at a time, so a single odd one can't block the rest. */
export const MonthSchema = v.object({ games: v.array(v.unknown()) });
