import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { connect, expect, serveGames, test } from './fixtures';

test.beforeEach(({ page }) => serveGames(page));

const analyzed = 'Based on 3 analyzed games.';
/** The real engine does this work, so a slow machine needs a while. */
const waitForAnalysis = (page: Page) =>
  expect(page.getByText(analyzed)).toBeVisible({ timeout: 60_000 });

test('from username to review, openings and practice', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);

  await page.getByRole('link', { name: 'Games' }).click();
  await page.getByRole('link', { name: /opponent-1 / }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Lost by checkmate against opponent-1',
  );
  await page.getByRole('button', { name: 'Next mistake' }).click();
  await expect(page.getByRole('heading', { name: 'Ke7 is a blunder' })).toBeVisible();
  await expect(page.getByText('This allows mate in 1, starting with Qxe5#.')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('button', { name: /^Qxe5#/ })).toHaveAttribute(
    'aria-current',
    'step',
  );

  await page.getByRole('link', { name: 'Openings' }).click();
  await expect(page.getByText(/tournament games between players rated 2400/)).toBeVisible();
  await expect(page.getByRole('heading', { name: /^You play Qh5\. Masters prefer/ })).toBeVisible();
  await page.getByRole('radio', { name: 'As Black' }).check();
  await expect(page.getByText('Your opponents left master play before you did')).toBeVisible();

  await page.getByRole('link', { name: 'Train' }).click();
  await expect(page.getByText('3 positions ready')).toBeVisible();
  await page.getByLabel('Move it on the board, or type it').fill('Zz9');
  await page.getByRole('button', { name: 'Check move' }).click();
  await expect(page.getByRole('alert')).toContainText('isn’t a legal move');
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(page.getByRole('heading', { name: /^The move is/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next position' }).click();
  await expect(page.getByText('2 positions ready')).toBeVisible();
});

test('practice accepts moves made on the board', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);
  await page.goto('/#/train');
  // Keep going until the position where White has mate with the queen.
  for (let i = 0; i < 3; i++) {
    if (await page.getByText('against opponent-3').isVisible()) break;
    await page.getByRole('button', { name: 'Show the answer' }).click();
    await page.getByRole('button', { name: 'Next position' }).click();
  }
  const board = page.locator('cg-board');
  const box = (await board.boundingBox())!;
  const square = (file: number, rank: number) => ({
    x: ((file + 0.5) * box.width) / 8,
    y: ((8 - rank + 0.5) * box.height) / 8,
  });
  await board.click({ position: square(7, 5) });
  await board.click({ position: square(5, 7) });
  await expect(page.getByRole('heading', { name: 'Qxf7# is the strongest move' })).toBeVisible();
});

test('keeps everything after a reload, even one in the middle of analysis', async ({ page }) => {
  await connect(page);
  await expect(page.getByRole('heading', { name: 'What to work on' })).toBeVisible();
  await page.reload();
  await waitForAnalysis(page);
  await page.reload();
  await expect(page.getByText(analyzed)).toBeVisible({ timeout: 3_000 });
});

test('explains connection problems and recovers', async ({ page }) => {
  await connect(page, 'nobody');
  await expect(page.getByRole('alert')).toContainText('no player with that username');
  await connect(page, 'not a name');
  await expect(page.getByRole('alert')).toContainText('isn’t a chess.com username');
  await page.route('**/api/chesscom/**', (route) => route.abort());
  await connect(page);
  await expect(page.getByRole('alert')).toContainText('Couldn’t reach chess.com');
  await page.unroute('**/api/chesscom/**');
  await serveGames(page);
  await page.getByRole('button', { name: 'Get my games' }).click();
  await expect(page.getByRole('heading', { name: 'What to work on' })).toBeVisible();
});

test('backs up, removes and restores data', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);
  await page.goto('/#/settings');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save a backup' }).click();
  const file = await readFile(await (await download).path());

  await page.getByRole('button', { name: 'Remove account and data' }).click();
  await page.getByRole('button', { name: 'Remove everything' }).click();
  await expect(page.getByLabel('Your chess.com username')).toBeVisible();

  await page.route('**/games/2026/01', (route) => route.fulfill({ json: { games: [] } }));
  await connect(page);
  await expect(page.getByText('No games to learn from yet')).toBeVisible();
  await page.goto('/#/settings');
  const upload = (buffer: Buffer) =>
    page
      .getByLabel('Restore a backup')
      .setInputFiles({ name: 'luft.json', mimeType: 'application/json', buffer });
  await upload(Buffer.from('{}'));
  await expect(page.getByText('isn’t a complete Luft backup')).toBeVisible();
  await upload(file);
  await expect(page.getByText('Restored 3 games.')).toBeVisible();
  await page.goto('/#/coach');
  await waitForAnalysis(page);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`has no detectable accessibility problems or overflow, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const check = async (name: string) => {
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target).join(' ')}`),
      ).toEqual([]);
      await page.setViewportSize({ width: 360, height: 740 });
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${name} scrolls sideways on a phone`).toBe(0);
      await page.setViewportSize({ width: 1280, height: 800 });
    };
    await page.goto('/');
    await check('connect');
    await connect(page);
    await waitForAnalysis(page);
    const review = 'games/00000000-0000-4000-8000-000000000001/4';
    for (const route of ['coach', 'games', review, 'openings', 'train', 'settings']) {
      await page.goto(`/#/${route}`);
      if (route === 'openings') await expect(page.getByText(/tournament games/)).toBeVisible();
      await check(route);
    }
  });
}
