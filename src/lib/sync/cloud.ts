// Loaded only when sync is used, so it costs nothing otherwise.
import { AuthClient, isAuthError, isAuthRetryableFetchError } from '@supabase/auth-js';
import { PostgrestClient } from '@supabase/postgrest-js';
import type { Remote } from './exchange';
import { parseRecord, type RecordKey } from './records';
import { SESSION_KEY } from './session';

const URL_BASE = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_KEY;
const TIMEOUT_MS = 30_000;

export type AuthProblem =
  | 'credentials'
  | 'unconfirmed'
  | 'exists'
  | 'taken'
  | 'closed'
  | 'weak'
  | 'not-allowed'
  | 'busy'
  | 'offline'
  | 'signed-out'
  | 'unexpected';

export class CloudError extends Error {
  constructor(readonly problem: AuthProblem) {
    super(problem);
  }
}

const PROBLEMS: Record<string, AuthProblem> = {
  invalid_credentials: 'credentials',
  email_not_confirmed: 'unconfirmed',
  user_already_exists: 'exists',
  email_exists: 'exists',
  signup_disabled: 'closed',
  weak_password: 'weak',
  same_password: 'weak',
  email_address_not_authorized: 'not-allowed',
  over_email_send_rate_limit: 'busy',
  over_request_rate_limit: 'busy',
};

function problemWith(error: unknown): CloudError {
  if (error instanceof CloudError) return error;
  if (isAuthRetryableFetchError(error)) return new CloudError('offline');
  if (isAuthError(error)) return new CloudError(PROBLEMS[error.code ?? ''] ?? 'unexpected');
  return new CloudError('offline');
}

const timed: typeof fetch = (input, init) => {
  const limit = AbortSignal.timeout(TIMEOUT_MS);
  const signal = init?.signal ? AbortSignal.any([init.signal, limit]) : limit;
  return fetch(input, { ...init, signal });
};

const auth = new AuthClient({
  url: `${URL_BASE}/auth/v1`,
  headers: { apikey: KEY },
  storageKey: SESSION_KEY,
  flowType: 'pkce',
  fetch: timed,
});

const rest = new PostgrestClient(`${URL_BASE}/rest/v1`, {
  headers: { apikey: KEY },
  // Luft has its own schedule for trying again.
  retry: false,
  fetch: async (input, init) => {
    const headers = new Headers(init?.headers);
    headers.set('authorization', `Bearer ${(await session()).access_token}`);
    return timed(input, { ...init, headers });
  },
});

async function session() {
  const { data, error } = await auth.getSession();
  if (error && isAuthRetryableFetchError(error)) throw new CloudError('offline');
  if (!data.session) throw new CloudError('signed-out');
  return data.session;
}

/** Runs a sign-in request and turns its error into one of ours. */
async function ask<T extends { error: unknown }>(request: Promise<T>): Promise<T> {
  const answer = await request.catch((error: unknown) => {
    throw problemWith(error);
  });
  if (answer.error) throw problemWith(answer.error);
  return answer;
}

/** Where links in emails lead. */
const home = () => location.origin + location.pathname;

export function onPasswordReset(callback: () => void) {
  auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') callback();
  });
}

export async function currentEmail(): Promise<string> {
  return (await session()).user.email ?? '';
}
export async function signIn(email: string, password: string) {
  await ask(auth.signInWithPassword({ email, password }));
}
/** Whether the server takes new accounts, which its owner can turn off. */
export async function checkSignUps() {
  const response = await timed(`${URL_BASE}/auth/v1/settings`, { headers: { apikey: KEY } });
  if (!response.ok) throw new CloudError('offline');
  const { disable_signup: closed } = (await response.json()) as { disable_signup?: boolean };
  if (closed) throw new CloudError('closed');
}
export async function signUp(email: string, password: string) {
  const { data } = await ask(
    auth.signUp({ email, password, options: { emailRedirectTo: home() } }),
  ).catch((error: unknown) => {
    // The database refuses a second account, which arrives as an unnamed failure.
    if (error instanceof CloudError && error.problem === 'unexpected')
      throw new CloudError('taken');
    throw error;
  });
  // For an address that already has an account, Supabase answers with an empty one.
  if (data.user?.identities?.length === 0) throw new CloudError('exists');
}
export async function sendConfirmation(email: string) {
  await ask(auth.resend({ type: 'signup', email, options: { emailRedirectTo: home() } }));
}
export async function sendReset(email: string) {
  await ask(auth.resetPasswordForEmail(email, { redirectTo: home() }));
}
export async function setPassword(password: string) {
  await ask(auth.updateUser({ password }));
}
export async function signOut() {
  // Forgets this device even if the server can't be told.
  await auth.signOut({ scope: 'local' }).catch(() => undefined);
}

interface Failure {
  message: string;
}
function check(error: Failure | null) {
  if (error) throw new Error(error.message);
}

export async function deleteCopy() {
  const { user } = await session();
  check((await rest.from('records').delete().eq('user_id', user.id)).error);
}

export async function connectRemote(): Promise<Remote> {
  return {
    account: (await session()).user.id,
    async username() {
      const { data, error } = await rest
        .from('records')
        .select('data')
        .eq('kind', 'username')
        .maybeSingle();
      check(error);
      const record = data && parseRecord('username', 'username', data.data);
      return record?.kind === 'username' ? record.data : null;
    },
    async changes(after, limit) {
      const { data, error } = await rest
        .from('records')
        .select('kind,id,revision,seq')
        .gt('seq', after)
        .order('seq')
        .limit(limit);
      check(error);
      return data as (RecordKey & { seq: number })[];
    },
    async fetch(kind, ids) {
      const { data, error } = await rest
        .from('records')
        .select('id,data')
        .eq('kind', kind)
        .in('id', ids);
      check(error);
      return (data as { id: string; data: unknown }[])
        .map((row) => parseRecord(kind, row.id, row.data))
        .filter((record) => record !== null);
    },
    async send(records) {
      const { error } = await rest
        .from('records')
        .upsert(records, { onConflict: 'user_id,kind,id' });
      check(error);
    },
  };
}
