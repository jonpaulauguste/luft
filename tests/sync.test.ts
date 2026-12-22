import { describe, expect, it } from 'vitest';
import { nextCard, practisedAt, type Card } from '../src/lib/coach/training';
import { DifferentPlayerError, exchange, type Local, type Remote } from '../src/lib/sync/exchange';
import { parseRecord, recordOf, type RecordKey, type SyncRecord } from '../src/lib/sync/records';
import { makeGame } from './helpers';

const name = ({ kind, id }: RecordKey) => `${kind}/${id}`;
const on = () => new AbortController().signal;

/** Follows the same rules as the database in supabase/migrations. */
class Server implements Remote {
  account = 'me';
  rows = new Map<string, SyncRecord & { seq: number }>();
  sent = 0;
  fetched = 0;
  failAfter = Infinity;
  #seq = 0;
  username() {
    const row = this.rows.get('username/username');
    return Promise.resolve(row?.kind === 'username' ? row.data : null);
  }
  changes(after: number, limit: number) {
    const rows = [...this.rows.values()].filter((row) => row.seq > after);
    return Promise.resolve(rows.sort((a, b) => a.seq - b.seq).slice(0, limit));
  }
  fetch(kind: string, ids: string[]) {
    this.fetched += ids.length;
    return Promise.resolve(
      ids.map((id) => {
        const { kind: k, id: i, revision, data } = this.rows.get(`${kind}/${id}`)!;
        return { kind: k, id: i, revision, data } as SyncRecord;
      }),
    );
  }
  send(records: SyncRecord[]) {
    if (this.failAfter-- <= 0) return Promise.reject(new Error('offline'));
    this.sent += records.length;
    for (const record of records) {
      const old = this.rows.get(name(record));
      if (old && record.revision <= old.revision) continue;
      this.rows.set(name(record), { ...record, seq: ++this.#seq });
    }
    return Promise.resolve();
  }
}

class Device implements Local {
  records = new Map<string, SyncRecord>();
  outbox = new Map<string, number>();
  at: number | null = null;
  save(...records: SyncRecord[]) {
    for (const record of records) {
      this.records.set(name(record), record);
      this.outbox.set(name(record), record.revision);
    }
    return this;
  }
  username() {
    const row = this.records.get('username/username');
    return Promise.resolve(row?.kind === 'username' ? row.data : null);
  }
  position() {
    return Promise.resolve(this.at);
  }
  beginAccount() {
    this.at = 0;
    this.save(...this.records.values());
    return Promise.resolve();
  }
  outdated(keys: RecordKey[]) {
    return Promise.resolve(
      keys.filter((key) => key.revision > (this.records.get(name(key))?.revision ?? -1)),
    );
  }
  merge(records: SyncRecord[]) {
    for (const record of records) this.records.set(name(record), record);
    return Promise.resolve();
  }
  advance(_: string, keys: RecordKey[], seq: number) {
    this.at = seq;
    for (const key of keys) {
      if ((this.outbox.get(name(key)) ?? Infinity) <= key.revision) this.outbox.delete(name(key));
    }
    return Promise.resolve();
  }
  unsent(limit: number) {
    return Promise.resolve(
      [...this.outbox.keys()].slice(0, limit).map((key) => this.records.get(key)!),
    );
  }
  markSent(keys: RecordKey[]) {
    for (const key of keys) {
      if (this.outbox.get(name(key)) === key.revision) this.outbox.delete(name(key));
    }
    return Promise.resolve();
  }
}

const card = (id: string, now: number, solved = true, before?: Card) =>
  recordOf.card(nextCard(id, before, solved, now));

describe('syncing', () => {
  it('brings two devices to the same state, whoever goes first', async () => {
    const server = new Server();
    const mac = new Device().save(recordOf.username('sample'), card('a', 1000), card('b', 5000));
    const phone = new Device().save(card('b', 9000, false), card('c', 2000));
    await exchange(server, mac, on());
    await exchange(server, phone, on());
    await exchange(server, mac, on());
    expect(Object.fromEntries(mac.records)).toEqual(Object.fromEntries(phone.records));
    expect(mac.records.get('card/b')).toEqual(card('b', 9000, false));
    expect(mac.outbox.size + phone.outbox.size).toBe(0);
  });

  it('never lets an older change replace a newer one', async () => {
    const server = new Server();
    const mac = new Device().save(card('a', 9000));
    await exchange(server, mac, on());
    const phone = new Device().save(card('a', 1000));
    await exchange(server, phone, on());
    expect(server.rows.get('card/a')!.revision).toBe(9000);
    expect(phone.records.get('card/a')!.revision).toBe(9000);
    expect(phone.outbox.size).toBe(0);
  });

  it('carries on where it stopped after losing the connection', async () => {
    const server = new Server();
    const cards = Array.from({ length: 60 }, (_, i) => card(`c${i}`, i + 1));
    const mac = new Device().save(...cards);
    server.failAfter = 1;
    await expect(exchange(server, mac, on())).rejects.toThrow('offline');
    expect(mac.outbox.size).toBe(35);
    server.failAfter = Infinity;
    await exchange(server, mac, on());
    expect(server.rows.size).toBe(60);
    expect(server.sent).toBe(60);
  });

  it('reads long histories in pages and downloads nothing twice', async () => {
    const server = new Server();
    const mac = new Device().save(...Array.from({ length: 1201 }, (_, i) => card(`c${i}`, i + 1)));
    await exchange(server, mac, on());
    await exchange(server, mac, on());
    expect(server.fetched).toBe(0);
    const phone = new Device();
    await exchange(server, phone, on());
    await exchange(server, phone, on());
    expect(phone.records.size).toBe(1201);
    expect(server.fetched).toBe(1201);
  });

  it('lets the latest change to your repertoire win, removals included', async () => {
    const server = new Server();
    const choice = (kept: boolean, changed: number) =>
      recordOf.repertoire({ id: 'italian/white', kept, changed });
    const mac = new Device().save(choice(true, 1000));
    await exchange(server, mac, on());
    const phone = new Device();
    await exchange(server, phone, on());
    phone.save(choice(false, 2000));
    await exchange(server, phone, on());
    await exchange(server, mac, on());
    expect(mac.records.get('repertoire/italian/white')).toEqual(choice(false, 2000));
  });

  it('skips kinds of records that only a newer version knows', async () => {
    const server = new Server();
    const future = { kind: 'puzzle', id: 'p', revision: 5, data: {} } as unknown as SyncRecord;
    await server.send([future, card('a', 1)]);
    const phone = new Device();
    await exchange(server, phone, on());
    expect([...phone.records.keys()]).toEqual(['card/a']);
  });

  it('refuses to mix two players', async () => {
    const server = new Server();
    await exchange(server, new Device().save(recordOf.username('one')), on());
    const other = new Device().save(recordOf.username('two'), card('a', 1));
    await expect(exchange(server, other, on())).rejects.toThrow(DifferentPlayerError);
    expect(server.rows.size).toBe(1);
  });

  it('changes nothing once stopped', async () => {
    const server = new Server();
    await exchange(server, new Device().save(card('a', 1)), on());
    const phone = new Device();
    const stopped = AbortSignal.abort();
    await expect(exchange(server, phone, stopped)).rejects.toThrow();
    expect(phone.records.size).toBe(0);
  });
});

describe('records', () => {
  it('works out when a card was last practised', () => {
    let last: Card | undefined;
    for (const now of [5, 6, 7, 8, 9, 10, 11]) {
      last = nextCard('a', last, true, now);
      expect(practisedAt(last)).toBe(now);
    }
    expect(practisedAt(nextCard('a', last, false, 12))).toBe(12);
  });
  it('turns away data that isn’t what it claims to be', () => {
    const game = makeGame('e4 e5');
    expect(parseRecord('game', game.id, game)).toEqual(recordOf.game(game));
    expect(parseRecord('game', 'other', game)).toBeNull();
    expect(parseRecord('game', game.id, { ...game, url: 'javascript:alert(1)' })).toBeNull();
    expect(parseRecord('card', 'a', { id: 'a', streak: -1, due: 0 })).toBeNull();
    const choice = { id: 'italian/white', kept: true, changed: 7 };
    expect(parseRecord('repertoire', choice.id, choice)).toEqual(recordOf.repertoire(choice));
    expect(parseRecord('repertoire', 'x', { ...choice, id: 'x' })).toBeNull();
    const analysis = { gameId: game.id, version: 999, positions: [] };
    expect(parseRecord('analysis', game.id, analysis)).toBeNull();
  });
});
