import * as db from '../db/db';
import type { AuthProblem } from '../sync/cloud';
import { DifferentPlayerError, exchange } from '../sync/exchange';
import { cameFromEmail, hasSession } from '../sync/session';
import { app } from './app.svelte';

const AUTH_TEXT: Record<AuthProblem, string> = {
  credentials: 'That email and password don’t match. Check both, then try again.',
  unconfirmed: 'Confirm your email first. Open the link in the email from Supabase.',
  exists: 'That email already has an account. Sign in instead.',
  taken: 'Couldn’t create an account. Luft allows only one, so sign in if you already have it.',
  closed:
    'New accounts aren’t open yet. Everything else works without one, and a backup moves your data to another device.',
  weak: 'Choose a different password. A longer one is safer.',
  'not-allowed': 'Supabase can’t send to that address. Use the email of your Supabase account.',
  busy: 'Too many tries. Wait an hour, then try again.',
  offline: 'Couldn’t reach the sync server. Check your connection, then try again.',
  'signed-out': 'You’ve been signed out. Sign in again to keep syncing.',
  unexpected: 'Something went wrong while signing in. Try again later.',
};

const SOON_MS = 2500;
const RETRY_MS = [30_000, 120_000, 600_000];

const cloud = () => import('../sync/cloud');
const problemIn = (error: unknown): AuthProblem =>
  (error as { problem?: AuthProblem }).problem ?? 'offline';

class Sync {
  /** `confirm` waits for the emailed link. `reset` waits for a new password. */
  stage = $state<'off' | 'confirm' | 'on' | 'reset'>(hasSession() ? 'on' : 'off');
  email = $state('');
  /** A sign-in request is under way. */
  asking = $state(false);
  syncing = $state(false);
  /** Unix milliseconds. */
  lastSynced = $state<number | null>(null);
  problem = $state<string | null>(null);

  #timer: ReturnType<typeof setTimeout> | undefined;
  #failures = 0;
  #stopper = new AbortController();
  #running: Promise<void> | null = null;

  /** Resolves once this device has caught up, or straight away if sync is off. */
  async start() {
    app.onsaved = () => this.#soon();
    window.addEventListener('online', () => void this.now());
    document.addEventListener('visibilitychange', () => {
      if (this.stage !== 'on') return;
      // Leaving is the last chance to send. Coming back is the time to look for changes.
      void this.now();
    });
    if (this.stage === 'off' && !cameFromEmail()) return;
    await this.#open();
  }

  async #open() {
    try {
      const { currentEmail, onPasswordReset } = await cloud();
      onPasswordReset(() => (this.stage = 'reset'));
      this.email = await currentEmail();
      if (this.stage !== 'reset') this.stage = 'on';
    } catch (error) {
      const problem = problemIn(error);
      if (problem === 'signed-out') {
        const wasOn = this.stage === 'on';
        history.replaceState(null, '', location.pathname + location.hash);
        this.stage = 'off';
        this.problem = wasOn
          ? AUTH_TEXT[problem]
          : 'That link was opened in a different browser from the one you started in. Sign in here to finish.';
        return;
      }
    }
    if (cameFromEmail()) history.replaceState(null, '', location.pathname + location.hash);
    await this.now();
  }

  #soon() {
    if (this.stage !== 'on') return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => void this.now(), SOON_MS);
  }

  async now() {
    if (this.stage !== 'on') return;
    clearTimeout(this.#timer);
    if (this.#running) {
      // Changes made during a run may have missed it.
      this.#soon();
      return this.#running;
    }
    this.#running = this.#run(this.#stopper.signal);
    await this.#running;
    this.#running = null;
  }

  async #run(signal: AbortSignal) {
    this.syncing = true;
    try {
      const remote = await (await cloud()).connectRemote();
      // One tab at a time, so they don't send the same things twice.
      await navigator.locks.request('luft-sync', { signal }, () =>
        exchange(remote, { ...db.syncStore, merge: (records) => app.absorb(records) }, signal),
      );
      this.lastSynced = Date.now();
      this.problem = null;
      this.#failures = 0;
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof DifferentPlayerError) {
        this.problem = `Your synced games belong to chess.com player ${error.theirs}. Remove the data on this device before syncing it.`;
        return;
      }
      if (problemIn(error) === 'signed-out') {
        this.stage = 'off';
        this.problem = AUTH_TEXT['signed-out'];
        return;
      }
      this.problem =
        'Couldn’t reach the sync server. Everything is saved on this device, and Luft will try again.';
      this.#timer = setTimeout(
        () => void this.now(),
        RETRY_MS[Math.min(this.#failures++, RETRY_MS.length - 1)],
      );
    } finally {
      this.syncing = false;
    }
  }

  /** Runs one step of signing in, and puts any problem into words. */
  async #ask(work: (api: Awaited<ReturnType<typeof cloud>>) => Promise<void>): Promise<boolean> {
    if (this.asking) return false;
    this.asking = true;
    this.problem = null;
    try {
      await work(await cloud());
      return true;
    } catch (error) {
      if (problemIn(error) === 'unconfirmed') this.stage = 'confirm';
      this.problem = AUTH_TEXT[problemIn(error)];
      return false;
    } finally {
      this.asking = false;
    }
  }

  async signIn(email: string, password: string) {
    this.email = email;
    if (!(await this.#ask((api) => api.signIn(email, password)))) return;
    this.stage = 'on';
    // Ask the browser not to clear our data when space runs low.
    void navigator.storage?.persist?.();
    await this.now();
    void app.resume();
  }
  /** Asks before anyone types in an email for nothing. */
  canSignUp = () => this.#ask((api) => api.checkSignUps());
  async signUp(email: string, password: string) {
    this.email = email;
    if (await this.#ask((api) => api.signUp(email, password))) this.stage = 'confirm';
  }
  sendConfirmation = () => this.#ask((api) => api.sendConfirmation(this.email));
  sendReset = (email: string) => this.#ask((api) => api.sendReset(email));
  async setPassword(password: string) {
    if (!(await this.#ask((api) => api.setPassword(password)))) return;
    this.stage = 'on';
    await this.now();
  }
  startOver() {
    this.stage = 'off';
    this.problem = null;
  }

  /** Leaves both copies as they are. */
  async signOut() {
    await this.#halt();
    await (await cloud()).signOut();
    this.stage = 'off';
    this.problem = null;
    this.lastSynced = null;
    await db.forgetAccount();
  }

  /** Deletes the copy on the server and signs out. This device keeps its own. */
  async deleteCopy() {
    await this.#halt();
    if (await this.#ask((api) => api.deleteCopy())) await this.signOut();
  }

  async #halt() {
    clearTimeout(this.#timer);
    this.#stopper.abort();
    await this.#running;
    this.#stopper = new AbortController();
  }
}

export const sync = new Sync();
