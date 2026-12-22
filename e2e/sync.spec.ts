import type { Page } from '@playwright/test';
import { FakeSupabase, OWNER } from './fake-supabase';
import { connect, expect, serveGames, test } from './fixtures';

async function signIn(page: Page, password = OWNER.password) {
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}
const analyzed = (page: Page) =>
  expect(page.getByText('Based on 3 analyzed games.')).toBeVisible({ timeout: 60_000 });
const synced = (page: Page) => expect(page.getByText(/Last synced at/)).toBeVisible();

test('two devices share games, analysis and progress', async ({ page, browser }) => {
  const server = new FakeSupabase();
  await server.serve(page.context());
  await serveGames(page);
  await connect(page);
  await analyzed(page);
  await page.goto('/#/train');
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(page.getByRole('heading', { name: /^The move is/ })).toBeVisible();
  await page.goto('/#/openings/vienna');
  await page.getByRole('checkbox', { name: 'I play this with White' }).check();
  await page.goto('/#/settings');
  await signIn(page, 'wrong');
  await expect(page.getByRole('alert')).toContainText('don’t match');
  await signIn(page);
  await synced(page);
  expect([...server.rows.values()].filter((row) => row.kind === 'analysis')).toHaveLength(3);

  const phone = await (await browser.newContext()).newPage();
  await server.serve(phone.context());
  await serveGames(phone);
  // With no engine, any analysis on this device must have come from the other one.
  await phone.route('**/engine/**', (route) => route.abort());
  await phone.goto('/');
  await phone.getByText('Already use Luft on another device?').click();
  await signIn(phone);
  await expect(phone.getByText('Based on 3 analyzed games.')).toBeVisible();
  await phone.unroute('**/engine/**');
  await phone.goto('/#/train');
  await expect(phone.getByText('2 positions ready')).toBeVisible();

  await phone.goto('/#/openings/vienna');
  await expect(phone.getByRole('checkbox', { name: 'I play this with White' })).toBeChecked();
  await phone.goto('/#/train');

  // Practise without a connection, then get it back.
  server.down = true;
  await phone.getByRole('button', { name: 'Show the answer' }).click();
  await phone.goto('/#/settings');
  await expect(phone.getByRole('alert')).toContainText('Everything is saved on this device');
  await phone.reload();
  server.down = false;
  await phone.getByRole('button', { name: 'Sync now' }).click();
  await synced(phone);

  await page.reload();
  await page.goto('/#/train');
  await expect(page.getByText('1 position ready')).toBeVisible();
  await phone.context().close();
});

test('removing data here keeps the synced copy, which can be deleted', async ({ page }) => {
  const server = new FakeSupabase();
  await server.serve(page.context());
  await serveGames(page);
  await connect(page);
  await page.goto('/#/settings');
  await signIn(page);
  await synced(page);
  await page.getByRole('button', { name: 'Remove account and data' }).click();
  await expect(page.getByText(/neither is your synced copy/)).toBeVisible();
  await page.getByRole('button', { name: 'Remove everything' }).click();
  await expect(page.getByLabel('Your chess.com username')).toBeVisible();
  expect(server.rows.size).toBeGreaterThanOrEqual(4);

  await page.getByText('Already use Luft on another device?').click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'What to work on' })).toBeVisible();
  await page.goto('/#/settings');
  await synced(page);
  await page.getByRole('button', { name: 'Delete synced copy' }).click();
  await page.getByRole('button', { name: 'Delete synced copy' }).click();
  await expect(page.getByRole('button', { name: 'Create an account' })).toBeVisible();
  expect(server.rows.size).toBe(0);
  await page.goto('/#/games');
  await expect(page.getByRole('link', { name: /opponent-1 / })).toBeVisible();
});

test('a new account has to confirm its email first', async ({ page }) => {
  const server = new FakeSupabase();
  await server.serve(page.context());
  await serveGames(page);
  await connect(page);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Email').fill(OWNER.email);
  await page.getByLabel('Password', { exact: true }).fill(OWNER.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText(`Open the link sent to ${OWNER.email}`)).toBeVisible();
  await page.getByRole('button', { name: 'I’ve confirmed it' }).click();
  await signIn(page);
  await expect(page.getByRole('alert')).toContainText('Confirm your email first');
  server.confirmed = true;
  await page.getByRole('button', { name: 'I’ve confirmed it' }).click();
  await signIn(page);
  await synced(page);
});

test('closed sign-ups are explained before asking for anything', async ({ page }) => {
  const server = new FakeSupabase();
  server.signUps = false;
  await server.serve(page.context());
  await serveGames(page);
  await connect(page);
  await page.goto('/#/settings');
  await page.getByRole('button', { name: 'Create an account' }).click();
  await expect(page.getByRole('alert')).toContainText('New accounts aren’t open yet');
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});
