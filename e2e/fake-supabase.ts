import type { BrowserContext } from '@playwright/test';

export const OWNER = { email: 'owner@example.test', password: 'correct horse battery' };

interface Row {
  kind: string;
  id: string;
  revision: number;
  data: unknown;
  seq: number;
}

/** Answers like the real service, following the rules in supabase/migrations. */
export class FakeSupabase {
  rows = new Map<string, Row>();
  down = false;
  confirmed = true;
  signUps = true;
  #seq = 0;

  async serve(context: BrowserContext) {
    await context.route('https://*.supabase.co/**', async (route) => {
      if (this.down) return route.abort('connectionfailed');
      const request = route.request();
      const url = new URL(request.url());
      const body = (request.postDataJSON() ?? {}) as unknown;
      const reply = (json: unknown, status = 200) =>
        route.fulfill({
          status,
          json,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': '*',
            'access-control-expose-headers': 'x-supabase-api-version',
            'x-supabase-api-version': '2024-01-01',
          },
        });
      if (request.method() === 'OPTIONS') return reply({});
      if (url.pathname.startsWith('/auth/v1/')) {
        const [json, status] = this.#auth(url, body as typeof OWNER);
        return reply(json, status);
      }
      if (request.headers()['authorization'] !== 'Bearer owner-token') return reply({}, 401);
      return reply(this.#records(request.method(), url.searchParams, body as Row[]));
    });
  }

  #auth(url: URL, body: typeof OWNER): [unknown, number] {
    const user = { id: 'owner', email: OWNER.email, identities: [{}] };
    if (url.pathname.endsWith('/settings')) return [{ disable_signup: !this.signUps }, 200];
    if (url.pathname.endsWith('/signup')) {
      this.confirmed = false;
      return [user, 200];
    }
    if (url.pathname.endsWith('/token')) {
      const right = body.email === OWNER.email && body.password === OWNER.password;
      if (!right) return [{ code: 'invalid_credentials', message: 'Invalid' }, 400];
      if (!this.confirmed) return [{ code: 'email_not_confirmed', message: 'Unconfirmed' }, 400];
      const expires = Math.floor(Date.now() / 1000) + 3600;
      return [
        {
          access_token: 'owner-token',
          refresh_token: 'refresh',
          token_type: 'bearer',
          expires_in: 3600,
          expires_at: expires,
          user,
        },
        200,
      ];
    }
    return [{}, 200];
  }

  #records(method: string, query: URLSearchParams, body: Row[]): unknown {
    if (method === 'DELETE') {
      this.rows.clear();
      return [];
    }
    if (method === 'POST') {
      for (const row of body) {
        const key = `${row.kind}/${row.id}`;
        if (row.revision <= (this.rows.get(key)?.revision ?? -1)) continue;
        this.rows.set(key, { ...row, seq: ++this.#seq });
      }
      return [];
    }
    const after = Number(query.get('seq')?.slice('gt.'.length) ?? 0);
    const kind = query.get('kind')?.slice('eq.'.length);
    const ids = query.get('id')?.slice('in.('.length, -1).replaceAll('"', '').split(',');
    return [...this.rows.values()]
      .filter((row) => row.seq > after && (!kind || row.kind === kind))
      .filter((row) => !ids || ids.includes(row.id))
      .sort((a, b) => a.seq - b.seq);
  }
}
