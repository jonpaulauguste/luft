import * as v from 'valibot';
import { ANALYSIS_VERSION } from '../analysis/analyze';
import { practisedAt, type Card } from '../coach/training';
import { AnalysisSchema, CardSchema, ChoiceSchema, GameSchema, UsernameSchema } from '../db/backup';
import type { Choice } from '../theory/repertoire';
import type { Analysis, Game } from '../types';

export type Kind = 'username' | 'game' | 'analysis' | 'card' | 'repertoire';
/** Names one version of one thing. The higher revision wins. */
export interface RecordKey {
  kind: Kind;
  id: string;
  revision: number;
}
export type SyncRecord = { id: string; revision: number } & (
  | { kind: 'username'; data: string }
  | { kind: 'game'; data: Game }
  | { kind: 'analysis'; data: Analysis }
  | { kind: 'card'; data: Card }
  | { kind: 'repertoire'; data: Choice }
);

/** The order they're sent in, so an analysis never arrives before its game. */
export const KINDS: Kind[] = ['username', 'game', 'analysis', 'card', 'repertoire'];

// Usernames and games never change, so any copy will do.
export const recordOf = {
  username: (data: string): SyncRecord => ({ kind: 'username', id: 'username', revision: 0, data }),
  game: (data: Game): SyncRecord => ({ kind: 'game', id: data.id, revision: 0, data }),
  analysis: (data: Analysis): SyncRecord => ({
    kind: 'analysis',
    id: data.gameId,
    revision: data.version,
    data,
  }),
  card: (data: Card): SyncRecord => ({
    kind: 'card',
    id: data.id,
    revision: Math.max(0, Math.round(practisedAt(data))),
    data,
  }),
  repertoire: (data: Choice): SyncRecord => ({
    kind: 'repertoire',
    id: data.id,
    revision: Math.max(0, Math.round(data.changed)),
    data,
  }),
};

const SCHEMAS = {
  username: UsernameSchema,
  game: GameSchema,
  analysis: AnalysisSchema,
  card: CardSchema,
  repertoire: ChoiceSchema,
};

/** Checks something that came from outside. Null if it isn't what it claims to be. */
export function parseRecord(kind: Kind, id: string, data: unknown): SyncRecord | null {
  const parsed = v.safeParse(SCHEMAS[kind], data);
  if (!parsed.success) return null;
  const record = recordOf[kind](parsed.output as never);
  if (record.id !== id) return null;
  if (record.kind === 'analysis' && record.revision !== ANALYSIS_VERSION) return null;
  return record;
}
