import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { expect, it } from 'vitest';
import { loadAll, replaceAll, save, syncStore } from '../src/lib/db/db';
import { recordOf } from '../src/lib/sync/records';
import { makeGame } from './helpers';

it('keeps everything from version 2, and makes the next sync compare again', async () => {
  const old = await openDB('luft', 2, {
    upgrade(database) {
      for (const name of ['games', 'cards']) database.createObjectStore(name, { keyPath: 'id' });
      database.createObjectStore('analyses', { keyPath: 'gameId' });
      database.createObjectStore('settings');
      database.createObjectStore('outbox', { keyPath: ['kind', 'id'] });
    },
  });
  const game = makeGame('e4 e5');
  const card = { id: 'a', streak: 1, due: 5 };
  await old.put('games', game);
  await old.put('cards', card);
  await old.put('settings', 'sample', 'username');
  await old.put('settings', 'me 42', 'sync-position');
  await old.put('outbox', { kind: 'card', id: 'a', revision: 1 });
  old.close();

  expect(await loadAll()).toEqual({
    username: 'sample',
    games: [game],
    analyses: [],
    cards: [card],
    repertoire: [],
  });
  expect(await syncStore.position('me')).toBeNull();
  expect(await syncStore.unsent(10)).toHaveLength(1);
});

it('saves your repertoire, queues it for sync and takes it from other devices', async () => {
  await replaceAll({ username: 'sample', games: [], analyses: [], cards: [], repertoire: [] });
  const choice = (kept: boolean, changed: number) =>
    recordOf.repertoire({ id: 'italian/white', kept, changed });
  await save([choice(true, 10)]);
  expect(await syncStore.unsent(10)).toEqual([choice(true, 10)]);
  expect(await syncStore.merge([choice(false, 5)])).toEqual([]);
  expect(await syncStore.merge([choice(false, 20)])).toHaveLength(1);
  expect((await loadAll()).repertoire).toEqual([{ id: 'italian/white', kept: false, changed: 20 }]);
});
