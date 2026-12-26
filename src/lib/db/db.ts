import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction } from 'idb';
import type { Card } from '../coach/training';
import type { Local } from '../sync/exchange';
import { KINDS, recordOf, type Kind, type RecordKey, type SyncRecord } from '../sync/records';
import type { Choice } from '../theory/repertoire';
import type { Analysis, Game } from '../types';

interface LuftDB extends DBSchema {
  games: { key: string; value: Game };
  analyses: { key: string; value: Analysis };
  cards: { key: string; value: Card };
  repertoire: { key: string; value: Choice };
  settings: { key: string; value: string };
  /** What changed here since it was last sent to the sync server. */
  outbox: { key: [string, string]; value: RecordKey };
}

/** The setting that remembers how far this device has synced. */
const POSITION = 'sync-position';

let connection: Promise<IDBPDatabase<LuftDB>> | undefined;

/** Called if another tab still has an older version of Luft open. */
let onBlocked: () => void = () => undefined;
export const whenBlocked = (callback: () => void) => (onBlocked = callback);

function db() {
  connection ??= openDB<LuftDB>('luft', 3, {
    blocked: () => onBlocked(),
    blocking: (_, __, event) => (event.target as IDBDatabase).close(),
    async upgrade(database, oldVersion, _, tx) {
      if (oldVersion < 1) {
        database.createObjectStore('games', { keyPath: 'id' });
        database.createObjectStore('analyses', { keyPath: 'gameId' });
        database.createObjectStore('cards', { keyPath: 'id' });
        database.createObjectStore('settings');
      }
      if (oldVersion < 2) database.createObjectStore('outbox', { keyPath: ['kind', 'id'] });
      if (oldVersion < 3) database.createObjectStore('repertoire', { keyPath: 'id' });
      // The version before may have skipped kinds of records it didn't know. Compare again.
      await tx.objectStore('settings').delete(POSITION);
    },
  });
  return connection;
}

/** Enough to show the app. Everything else takes several times as long to read. */
export async function loadGames() {
  const database = await db();
  const [username, games] = await Promise.all([
    database.get('settings', 'username'),
    database.getAll('games'),
  ]);
  return { username: username ?? null, games };
}

export async function loadProgress() {
  const database = await db();
  const [analyses, cards, repertoire] = await Promise.all([
    database.getAll('analyses'),
    database.getAll('cards'),
    database.getAll('repertoire'),
  ]);
  return { analyses, cards, repertoire };
}

export async function loadAll() {
  const [first, rest] = await Promise.all([loadGames(), loadProgress()]);
  return { ...first, ...rest };
}

const STORES = ['games', 'analyses', 'cards', 'repertoire', 'settings', 'outbox'] as const;
type Transaction = IDBPTransaction<LuftDB, typeof STORES, 'readwrite'>;
const keyOf = ({ kind, id, revision }: RecordKey): RecordKey => ({ kind, id, revision });

const write = async () => (await db()).transaction(STORES, 'readwrite');

function put(tx: Transaction, record: SyncRecord): Promise<unknown> {
  switch (record.kind) {
    case 'username':
      return tx.objectStore('settings').put(record.data, 'username');
    case 'game':
      return tx.objectStore('games').put(record.data);
    case 'analysis':
      return tx.objectStore('analyses').put(record.data);
    case 'card':
      return tx.objectStore('cards').put(record.data);
    case 'repertoire':
      return tx.objectStore('repertoire').put(record.data);
  }
}

async function read(tx: Transaction, kind: Kind, id: string): Promise<SyncRecord | null> {
  switch (kind) {
    case 'username': {
      const data = await tx.objectStore('settings').get('username');
      return data ? recordOf.username(data) : null;
    }
    case 'game': {
      const data = await tx.objectStore('games').get(id);
      return data ? recordOf.game(data) : null;
    }
    case 'analysis': {
      const data = await tx.objectStore('analyses').get(id);
      return data ? recordOf.analysis(data) : null;
    }
    case 'card': {
      const data = await tx.objectStore('cards').get(id);
      return data ? recordOf.card(data) : null;
    }
    case 'repertoire': {
      const data = await tx.objectStore('repertoire').get(id);
      return data ? recordOf.repertoire(data) : null;
    }
  }
}

/** Saves changes made on this device, and notes that they need sending. */
export async function save(records: SyncRecord[]) {
  const tx = await write();
  const outbox = tx.objectStore('outbox');
  await Promise.all([
    ...records.flatMap((record) => [put(tx, record), outbox.put(keyOf(record))]),
    tx.done,
  ]);
}

/** Swaps everything in one transaction, so a failure leaves the old data in place. */
export async function replaceAll(data: {
  username: string | null;
  games: Game[];
  analyses: Analysis[];
  cards: Card[];
  repertoire: Choice[];
}) {
  const tx = await write();
  const [games, analyses, cards, repertoire, settings] = [
    tx.objectStore('games'),
    tx.objectStore('analyses'),
    tx.objectStore('cards'),
    tx.objectStore('repertoire'),
    tx.objectStore('settings'),
  ];
  await Promise.all([
    // This also forgets how far we'd synced, so the next sync starts afresh.
    ...STORES.map((name) => tx.objectStore(name).clear()),
    ...data.games.map((game) => games.put(game)),
    ...data.analyses.map((analysis) => analyses.put(analysis)),
    ...data.cards.map((card) => cards.put(card)),
    ...data.repertoire.map((choice) => repertoire.put(choice)),
    ...(data.username ? [settings.put(data.username, 'username')] : []),
    tx.done,
  ]);
}

/** Makes the next sync compare everything again. */
export async function forgetAccount() {
  await (await db()).delete('settings', POSITION);
}

/** This device's side of syncing. */
export const syncStore: Omit<Local, 'merge'> & { merge: typeof merge } = {
  async username() {
    return (await (await db()).get('settings', 'username')) ?? null;
  },
  async position(account) {
    const saved = await (await db()).get('settings', POSITION);
    const [owner, seq] = saved?.split(' ') ?? [];
    return owner === account ? Number(seq) : null;
  },
  async beginAccount(account) {
    const { username, games, analyses, cards, repertoire } = await loadAll();
    const tx = await write();
    const outbox = tx.objectStore('outbox');
    await Promise.all([
      outbox.clear(),
      ...[
        ...(username ? [recordOf.username(username)] : []),
        ...games.map(recordOf.game),
        ...analyses.map(recordOf.analysis),
        ...cards.map(recordOf.card),
        ...repertoire.map(recordOf.repertoire),
      ].map((record) => outbox.put(keyOf(record))),
      tx.objectStore('settings').put(`${account} 0`, POSITION),
      tx.done,
    ]);
  },
  async outdated(keys) {
    const tx = await write();
    const known = await Promise.all(keys.map(({ kind, id }) => read(tx, kind, id)));
    return keys.filter((key, i) => key.revision > (known[i]?.revision ?? -1));
  },
  merge,
  async advance(account, keys, seq) {
    const tx = await write();
    const outbox = tx.objectStore('outbox');
    await Promise.all([
      ...keys.map(async (key) => {
        const unsent = await outbox.get([key.kind, key.id]);
        if (unsent && unsent.revision <= key.revision) await outbox.delete([key.kind, key.id]);
      }),
      tx.objectStore('settings').put(`${account} ${seq}`, POSITION),
    ]);
    await tx.done;
  },
  async unsent(limit) {
    const tx = await write();
    const outbox = tx.objectStore('outbox');
    for (const kind of KINDS) {
      const range = IDBKeyRange.bound([kind, ''], [kind, '\uffff']);
      const keys = await outbox.getAll(range, limit);
      const records = await Promise.all(keys.map(({ id }) => read(tx, kind, id)));
      const found = records.filter((record) => record !== null);
      if (found.length > 0) return found;
    }
    return [];
  },
  async markSent(keys) {
    const tx = await write();
    const outbox = tx.objectStore('outbox');
    await Promise.all(
      keys.map(async ({ kind, id, revision }) => {
        // It may have changed again while it was being sent.
        if ((await outbox.get([kind, id]))?.revision === revision) await outbox.delete([kind, id]);
      }),
    );
    await tx.done;
  },
};

/** Saves what came from another device, unless ours is newer. Returns what was saved. */
async function merge(records: SyncRecord[]): Promise<SyncRecord[]> {
  const tx = await write();
  const saved: SyncRecord[] = [];
  await Promise.all(
    records.map(async (record) => {
      const ours = await read(tx, record.kind, record.id);
      if (record.revision <= (ours?.revision ?? -1)) return;
      await put(tx, record);
      saved.push(record);
    }),
  );
  await tx.done;
  return saved;
}
