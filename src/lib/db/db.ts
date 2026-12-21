import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Card } from '../coach/training';
import type { Analysis, Game } from '../types';

interface LuftDB extends DBSchema {
  games: { key: string; value: Game };
  analyses: { key: string; value: Analysis };
  cards: { key: string; value: Card };
  settings: { key: string; value: string };
}

let connection: Promise<IDBPDatabase<LuftDB>> | undefined;

function db() {
  connection ??= openDB<LuftDB>('luft', 1, {
    upgrade(database, oldVersion) {
      if (oldVersion < 1) {
        database.createObjectStore('games', { keyPath: 'id' });
        database.createObjectStore('analyses', { keyPath: 'gameId' });
        database.createObjectStore('cards', { keyPath: 'id' });
        database.createObjectStore('settings');
      }
    },
  });
  return connection;
}

export async function loadAll() {
  const database = await db();
  const [username, games, analyses, cards] = await Promise.all([
    database.get('settings', 'username'),
    database.getAll('games'),
    database.getAll('analyses'),
    database.getAll('cards'),
  ]);
  return { username: username ?? null, games, analyses, cards };
}

export async function saveUsername(username: string) {
  await (await db()).put('settings', username, 'username');
}

export async function saveGames(games: Game[]) {
  const tx = (await db()).transaction('games', 'readwrite');
  await Promise.all([...games.map((game) => tx.store.put(game)), tx.done]);
}

export async function saveAnalysis(analysis: Analysis) {
  await (await db()).put('analyses', analysis);
}

export async function saveCard(card: Card) {
  await (await db()).put('cards', card);
}

/** Swaps everything in one transaction, so a failure leaves the old data in place. */
export async function replaceAll(data: {
  username: string | null;
  games: Game[];
  analyses: Analysis[];
  cards: Card[];
}) {
  const tx = (await db()).transaction(['games', 'analyses', 'cards', 'settings'], 'readwrite');
  const [games, analyses, cards, settings] = [
    tx.objectStore('games'),
    tx.objectStore('analyses'),
    tx.objectStore('cards'),
    tx.objectStore('settings'),
  ];
  await Promise.all([
    games.clear(),
    analyses.clear(),
    cards.clear(),
    settings.clear(),
    ...data.games.map((game) => games.put(game)),
    ...data.analyses.map((analysis) => analyses.put(analysis)),
    ...data.cards.map((card) => cards.put(card)),
    ...(data.username ? [settings.put(data.username, 'username')] : []),
    tx.done,
  ]);
}
