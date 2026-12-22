import { KINDS, type Kind, type RecordKey, type SyncRecord } from './records';

/** The copy on the server. */
export interface Remote {
  account: string;
  username(): Promise<string | null>;
  /** What changed after the given number, oldest first, without the data. */
  changes(after: number, limit: number): Promise<(RecordKey & { seq: number })[]>;
  /** Leaves out anything that doesn't pass its checks. */
  fetch(kind: Kind, ids: string[]): Promise<SyncRecord[]>;
  /** Keeps the server's version where that one is newer. */
  send(records: SyncRecord[]): Promise<void>;
}

/** The copy on this device. */
export interface Local {
  username(): Promise<string | null>;
  /** How far this account has been read. Null if this device hasn't synced with it. */
  position(account: string): Promise<number | null>;
  /** Marks everything here as unsent, and starts reading from the beginning. */
  beginAccount(account: string): Promise<void>;
  /** The ones the server has a newer version of. */
  outdated(keys: RecordKey[]): Promise<RecordKey[]>;
  merge(records: SyncRecord[]): Promise<void>;
  /** Remembers these are read, and that anything they match needn't be sent. */
  advance(account: string, keys: RecordKey[], seq: number): Promise<void>;
  unsent(limit: number): Promise<SyncRecord[]>;
  markSent(keys: RecordKey[]): Promise<void>;
}

export class DifferentPlayerError extends Error {
  constructor(readonly theirs: string) {
    super('The account belongs to another player');
  }
}

const CHANGES = 500;
const FETCH = 40;
const SEND = 25;

/** Reads what other devices changed, then sends what changed here. Safe to stop anywhere. */
export async function exchange(remote: Remote, local: Local, signal: AbortSignal): Promise<void> {
  const { account } = remote;
  let seq = await local.position(account);
  if (seq === null) {
    const [theirs, ours] = await Promise.all([remote.username(), local.username()]);
    if (theirs && ours && theirs !== ours) throw new DifferentPlayerError(theirs);
    signal.throwIfAborted();
    await local.beginAccount(account);
    seq = 0;
  }

  for (;;) {
    const changes = await remote.changes(seq, CHANGES);
    // A newer version of Luft may sync things this one hasn't heard of.
    const outdated = await local.outdated(changes.filter(({ kind }) => KINDS.includes(kind)));
    for (const kind of new Set(outdated.map((key) => key.kind))) {
      const ids = outdated.filter((key) => key.kind === kind).map((key) => key.id);
      for (let i = 0; i < ids.length; i += FETCH) {
        const records = await remote.fetch(kind, ids.slice(i, i + FETCH));
        signal.throwIfAborted();
        await local.merge(records);
      }
    }
    signal.throwIfAborted();
    if (changes.length > 0) {
      seq = changes.at(-1)!.seq;
      await local.advance(account, changes, seq);
    }
    if (changes.length < CHANGES) break;
  }

  for (;;) {
    const records = await local.unsent(SEND);
    signal.throwIfAborted();
    if (records.length === 0) return;
    await remote.send(records);
    signal.throwIfAborted();
    await local.markSent(records);
  }
}
