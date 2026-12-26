import { ANALYSIS_VERSION, analyzeGame } from '../analysis/analyze';
import { reportOn, type GameReport } from '../analysis/insights';
import { ChessComError, normalizeUsername, type ChessComErrorKind } from '../chesscom/client';
import { fetchNewer, fetchOlder, newerThan } from '../chesscom/sync';
import type { Card } from '../coach/training';
import * as db from '../db/db';
import type { Backup } from '../db/backup';
import { recordOf, type SyncRecord } from '../sync/records';
import { EnginePool } from '../engine/pool';
import { choiceId, type Choice } from '../theory/repertoire';
import type { Analysis, Color, Game } from '../types';
import { nextToAnalyze } from './queue';
import { speeds } from './speeds.svelte';

export const ERROR_TEXT: Record<ChessComErrorKind, string> = {
  'invalid-name': 'That isn’t a chess.com username. Use letters, numbers, hyphens or underscores.',
  'not-found': 'chess.com has no player with that username. Check the spelling.',
  busy: 'chess.com is limiting requests right now. Wait a minute, then try again.',
  unreachable: 'Couldn’t reach chess.com. Check your connection, then try again.',
  unexpected: 'chess.com sent something Luft couldn’t read. Try again later.',
};

/** How long opening the app waits for other devices' changes before carrying on. */
const CATCH_UP_MS = 8000;
/** The last checks on a game keep only some engines busy. The rest can start on another. */
const AT_ONCE = 2;
const PAUSE_KEY = 'luft-paused';
type Stored = Awaited<ReturnType<typeof db.loadAll>>;
const byNewest = (a: Game, b: Game) => b.endTime - a.endTime;

class App {
  /** Your games are here, so the app can be used. */
  ready = $state(false);
  /** What was learned from them is here too, which takes a moment longer. */
  loaded = $state(false);
  /** Set if the browser refuses to open storage, for example in some private windows. */
  storageFailed = $state(false);
  /** Another tab is keeping an older version of Luft open. */
  blocked = $state(false);
  username = $state<string | null>(null);
  /** Newest first. */
  games = $state.raw<Game[]>([]);
  analyses = $state.raw<Map<string, Analysis>>(new Map());
  reports = $state.raw<Map<string, GameReport>>(new Map());
  cards = $state.raw<Map<string, Card>>(new Map());
  #choices = $state.raw<Map<string, Choice>>(new Map());
  /** The openings you've chosen to play, as "italian/white", in the order you added them. */
  repertoire = $derived(
    [...this.#choices.values()]
      .filter((choice) => choice.kept)
      .sort((a, b) => a.changed - b.changed)
      .map((choice) => choice.id),
  );

  syncing = $state(false);
  syncError = $state<string | null>(null);
  /** The games the last check brought in. Null until a check has succeeded. */
  found = $state.raw<Game[] | null>(null);
  /** True once a request for older games has come back empty. */
  reachedStart = $state(false);

  paused = $state(localStorage.getItem(PAUSE_KEY) === 'yes');
  /** The games the engines are working on, the one that started first in front. */
  analyzing = $state.raw<string[]>([]);
  engineError = $state<string | null>(null);

  waiting = $derived(
    this.loaded ? this.games.filter((game) => !this.reports.has(game.id)).length : 0,
  );

  /** Only the speeds you've chosen. Everything you see is based on these. */
  chosenGames = $derived(this.games.filter(speeds.includes));
  chosenReports = $derived([...this.reports.values()].filter(({ game }) => speeds.includes(game)));

  /** Called after something changed on this device. */
  onsaved: () => void = () => undefined;

  #pool: EnginePool | null = null;
  #running = false;

  /** `catchUp` fetches what other devices did, which can save a lot of analysis. */
  async start(catchUp: () => Promise<void>) {
    db.whenBlocked(() => (this.blocked = true));
    try {
      const [first, rest] = await Promise.all([
        db.loadGames().then((saved) => {
          this.#adoptGames(saved);
          this.ready = true;
          return saved;
        }),
        db.loadProgress(),
      ]);
      await this.#adoptProgress({ ...first, ...rest });
    } catch {
      this.storageFailed = true;
    }
    this.ready = this.loaded = true;
    if (!this.storageFailed) {
      await Promise.race([catchUp(), new Promise((resolve) => setTimeout(resolve, CATCH_UP_MS))]);
    }
    await this.resume();
  }

  /** Looks for new games and analyzes what's left. */
  async resume() {
    if (this.username) await this.refresh();
    void this.#analyzeAll();
  }

  /** Takes in what another device did, unless ours is newer. */
  async absorb(incoming: SyncRecord[]) {
    const records = await db.syncStore.merge(incoming);
    if (records.length === 0) return;
    const games: Game[] = [];
    const analyses = new Map(this.analyses);
    const cards = new Map(this.cards);
    const choices = new Map(this.#choices);
    for (const record of records) {
      if (record.kind === 'username') this.username = record.data;
      else if (record.kind === 'game') games.push(record.data);
      else if (record.kind === 'analysis') analyses.set(record.id, record.data);
      else if (record.kind === 'card') cards.set(record.id, record.data);
      else choices.set(record.id, record.data);
    }
    if (games.length > 0) this.games = [...this.games, ...games].sort(byNewest);
    const byId = new Map(this.games.map((game) => [game.id, game]));
    const reports = new Map(this.reports);
    for (const { kind, id } of records) {
      const game = kind === 'game' || kind === 'analysis' ? byId.get(id) : undefined;
      const analysis = analyses.get(id);
      const report = game && analysis && reportOn(game, analysis);
      if (report) reports.set(id, report);
    }
    this.analyses = analyses;
    this.reports = reports;
    this.cards = cards;
    this.#choices = choices;
  }

  async #save(records: SyncRecord[]) {
    await db.save(records);
    this.onsaved();
  }

  #adoptGames({ username, games }: Pick<Stored, 'username' | 'games'>) {
    this.username = username;
    this.games = [...games].sort(byNewest);
    this.reachedStart = false;
  }

  async #adopt(data: Stored) {
    this.#adoptGames(data);
    await this.#adoptProgress(data);
  }

  async #adoptProgress(data: Omit<Stored, 'username'>) {
    const analyses = new Map(
      data.analyses.filter((a) => a.version === ANALYSIS_VERSION).map((a) => [a.gameId, a]),
    );
    const reports = new Map<string, GameReport>();
    let sliceStart = performance.now();
    for (const game of data.games) {
      const analysis = analyses.get(game.id);
      const report = analysis && reportOn(game, analysis);
      if (report) reports.set(game.id, report);
      // Hand control back to the browser now and then, so a big library can't freeze it.
      if (performance.now() - sliceStart > 30) {
        await new Promise((resolve) => setTimeout(resolve));
        sliceStart = performance.now();
      }
    }
    this.analyses = analyses;
    this.reports = reports;
    this.cards = new Map(data.cards.map((card) => [card.id, card]));
    this.#choices = new Map(data.repertoire.map((choice) => [choice.id, choice]));
  }

  async connect(input: string) {
    await this.#sync(async () => {
      const username = normalizeUsername(input);
      const { games, reachedStart } = await fetchOlder(username, Infinity, speeds.includes);
      await this.#save([recordOf.username(username)]);
      await this.#add(games);
      this.username = username;
      this.reachedStart = reachedStart;
      // Ask the browser not to clear our data when space runs low.
      void navigator.storage?.persist?.();
    });
  }

  async refresh() {
    await this.#sync(async () => {
      const newest = this.games[0];
      const games = newest
        ? await fetchNewer(this.username!, newerThan(newest.endTime, this.games.at(-1)!.endTime))
        : (await fetchOlder(this.username!)).games;
      this.found = await this.#add(games);
    });
  }

  async loadOlder() {
    await this.#sync(async () => {
      const { games, reachedStart } = await fetchOlder(
        this.username!,
        this.games.at(-1)?.endTime,
        speeds.includes,
      );
      await this.#add(games);
      this.reachedStart = reachedStart;
    });
  }

  async #sync(work: () => Promise<void>) {
    if (this.syncing) return;
    this.syncing = true;
    this.syncError = null;
    this.found = null;
    try {
      await work();
    } catch (error) {
      this.syncError =
        error instanceof ChessComError
          ? ERROR_TEXT[error.kind]
          : 'Couldn’t save your games. Your browser’s storage may be full or turned off.';
    } finally {
      this.syncing = false;
    }
    void this.#analyzeAll();
  }

  /** Saves the games we don't have yet, and returns them. */
  async #add(games: Game[]): Promise<Game[]> {
    const known = new Set(this.games.map((game) => game.id));
    const fresh = games.filter((game) => !known.has(game.id));
    if (fresh.length === 0) return fresh;
    await this.#save(fresh.map(recordOf.game));
    this.games = [...this.games, ...fresh].sort(byNewest);
    return fresh;
  }

  setPaused(paused: boolean) {
    this.paused = paused;
    localStorage.setItem(PAUSE_KEY, paused ? 'yes' : 'no');
    if (paused) this.#stopEngines();
    else void this.#analyzeAll();
  }

  retryEngine() {
    this.engineError = null;
    void this.#analyzeAll();
  }

  #stopEngines() {
    this.#pool?.stop();
    this.#pool = null;
  }

  async #analyzeAll() {
    if (!this.loaded || this.#running || this.paused || this.waiting === 0) return;
    this.#running = true;
    // Only one tab analyses at a time. Others wait here for their turn.
    await navigator.locks.request('luft-analysis', async () => {
      await Promise.all(Array.from({ length: AT_ONCE }, () => this.#analyzeInTurn()));
      this.#stopEngines();
      this.#running = false;
    });
    // Pausing and resuming quickly can end a run that should have carried on.
    if (!this.engineError) void this.#analyzeAll();
  }

  /** Takes one waiting game after another until none are left. */
  async #analyzeInTurn() {
    try {
      while (!this.paused && !this.engineError) {
        const taken = this.analyzing;
        const done = { has: (id: string) => this.reports.has(id) || taken.includes(id) };
        const game = nextToAnalyze(this.games, done, speeds.includes);
        if (!game) return;
        this.analyzing = [...taken, game.id];
        try {
          await this.#analyzeOne(game);
        } finally {
          this.analyzing = this.analyzing.filter((id) => id !== game.id);
        }
      }
    } catch (error) {
      const stopped = error instanceof DOMException && error.name === 'AbortError';
      if (stopped) return;
      this.engineError = 'The chess engine stopped working.';
      this.#stopEngines();
    }
  }

  async #analyzeOne(game: Game) {
    this.#pool ??= new EnginePool();
    const analysis = await analyzeGame(game, this.#pool);
    // The account may have been removed while this game was being analysed.
    if (!this.games.includes(game)) return;
    await this.#save([recordOf.analysis(analysis)]);
    const report = reportOn(game, analysis);
    if (!report) throw new Error('Analysis does not match its game');
    this.analyses = new Map(this.analyses).set(game.id, analysis);
    this.reports = new Map(this.reports).set(game.id, report);
  }

  async saveCard(card: Card) {
    this.cards = new Map(this.cards).set(card.id, card);
    await this.#save([recordOf.card(card)]);
  }

  async choose(lesson: string, side: Color, kept: boolean) {
    const choice = { id: choiceId(lesson, side), kept, changed: Date.now() };
    this.#choices = new Map(this.#choices).set(choice.id, choice);
    await this.#save([recordOf.repertoire(choice)]);
  }

  backup(): Backup | null {
    if (!this.username) return null;
    return {
      app: 'luft',
      format: 1,
      username: this.username,
      games: this.games,
      analyses: [...this.analyses.values()],
      cards: [...this.cards.values()],
      repertoire: [...this.#choices.values()],
    };
  }

  async restore({ username, games, analyses, cards, repertoire }: Backup) {
    const data = { username, games, analyses, cards, repertoire };
    await db.replaceAll(data);
    await this.#adopt(data);
    this.onsaved();
    this.#stopEngines();
    void this.#analyzeAll();
  }

  async removeEverything() {
    const empty = { username: null, games: [], analyses: [], cards: [], repertoire: [] };
    await db.replaceAll(empty);
    await this.#adopt(empty);
    this.#stopEngines();
    this.syncError = null;
    this.found = null;
  }
}

export const app = new App();
