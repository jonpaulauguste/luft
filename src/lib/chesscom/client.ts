import * as v from 'valibot';
import { ArchivesSchema, MonthSchema } from './schema';

/** Served by server/chesscom-relay.ts, which forwards to chess.com's public API. */
const API = 'api/chesscom';
const TIMEOUT_MS = 20_000;
const MAX_ATTEMPTS = 3;

export type ChessComErrorKind =
  'invalid-name' | 'not-found' | 'busy' | 'unreachable' | 'unexpected';

export class ChessComError extends Error {
  constructor(readonly kind: ChessComErrorKind) {
    super(kind);
    this.name = 'ChessComError';
  }
}

export interface Month {
  year: number;
  month: number;
}

export function normalizeUsername(input: string): string {
  const name = input.trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,30}$/.test(name)) throw new ChessComError('invalid-name');
  return name;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function request<T extends v.GenericSchema>(
  path: string,
  schema: T,
): Promise<v.InferOutput<T>> {
  for (let attempt = 1; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(`${API}/${path}`, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ChessComError('unreachable');
    }
    if (response.status === 404) throw new ChessComError('not-found');
    if (response.status === 429) {
      if (attempt === MAX_ATTEMPTS) throw new ChessComError('busy');
      await wait(2_000 * attempt);
      continue;
    }
    if (!response.ok)
      throw new ChessComError(response.status >= 500 ? 'unreachable' : 'unexpected');
    const body: unknown = await response.json().catch(() => null);
    const parsed = v.safeParse(schema, body);
    if (!parsed.success) throw new ChessComError('unexpected');
    return parsed.output;
  }
}

/** Months in which the player has games, newest first. */
export async function fetchMonths(username: string): Promise<Month[]> {
  const { archives } = await request(`${username}/games/archives`, ArchivesSchema);
  return archives
    .map((url) => /\/(\d{4})\/(\d{2})$/.exec(url))
    .filter((match) => match !== null)
    .map((match) => ({ year: Number(match[1]), month: Number(match[2]) }))
    .sort((a, b) => b.year - a.year || b.month - a.month);
}

export async function fetchMonth(username: string, { year, month }: Month): Promise<unknown[]> {
  const path = `${username}/games/${year}/${String(month).padStart(2, '0')}`;
  return (await request(path, MonthSchema)).games;
}
