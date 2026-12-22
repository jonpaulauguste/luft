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
  await expect(page.getByRole('heading', { name: 'How your openings score' })).toBeVisible();
  await page.getByRole('radio', { name: 'With Black' }).check();
  await expect(page.getByRole('link', { name: /Sicilian Najdorf/ })).toBeVisible();

  await page.getByRole('link', { name: 'Train' }).click();
  await expect(page.getByText('3 positions ready')).toBeVisible();
  await page.getByRole('button', { name: 'Show the answer' }).click();
  await expect(page.getByRole('heading', { name: /^The move is/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next position' }).click();
  await expect(page.getByText('2 positions ready')).toBeVisible();
});

/** Taps a square, seen from White's side unless told otherwise. */
async function tap(page: Page, square: string, flipped = false) {
  const board = page.locator('.sheet cg-board').first();
  // The board measures itself a frame after scrolling, which a test would outrun.
  await board.evaluate(async (element) => {
    element.scrollIntoView({ block: 'center' });
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  });
  const box = (await board.boundingBox())!;
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  await board.click({
    position: {
      x: (((flipped ? 7 - file : file) + 0.5) * box.width) / 8,
      y: (((flipped ? rank : 7 - rank) + 0.5) * box.height) / 8,
    },
  });
}
async function move(page: Page, from: string, to: string, flipped = false) {
  await tap(page, from, flipped);
  await tap(page, to, flipped);
}
const bar = (page: Page) => page.getByRole('img', { name: /^Evaluation: / });
const board = (page: Page) => page.getByRole('img', { name: /FEN/ });

test('practice hides the evaluation until solved, then lets you play on', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);
  await page.goto('/#/train');
  // Keep going until the position where White has mate with the queen.
  for (let i = 0; i < 3; i++) {
    if (await page.getByText('against opponent-3').isVisible()) break;
    await page.getByRole('button', { name: 'Show the answer' }).click();
    await page.getByRole('button', { name: 'Next position' }).click();
  }
  await expect(page.getByRole('img', { name: 'Evaluation hidden until you answer' })).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByText('Best moves here')).toHaveCount(0);
  await tap(page, 'h5');
  await tap(page, 'f7');
  await expect(page.getByRole('heading', { name: 'Qxf7# is the strongest move' })).toBeVisible();
  await expect(bar(page)).toHaveAccessibleName('Evaluation: White has won');

  // Go back to the puzzle and try something worse.
  await page.keyboard.press('ArrowLeft');
  await tap(page, 'h5');
  await tap(page, 'e2');
  await expect(page.getByRole('heading', { name: /^Qe2 is/ })).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: 'Back to the answer' }).click();
  await expect(page.getByRole('heading', { name: 'Qxf7# is the strongest move' })).toBeVisible();
});

test('an opening can be learned, then played from memory', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings');
  await page.getByRole('link', { name: /Scotch Game/ }).click();
  await expect(page.getByRole('heading', { name: 'What White wants' })).toBeVisible();
  await page.getByRole('button', { name: 'Next: e4' }).click();
  await expect(page.getByRole('heading', { name: '1. e4' })).toBeVisible();
  await expect(page.getByText(/of strong players choose it here/)).toBeVisible();
  // Playing the lesson's own move on the board moves the lesson along.
  await move(page, 'e7', 'e5');
  await expect(page.getByRole('heading', { name: '1… e5' })).toBeVisible();
  await page.getByRole('radio', { name: /^4\.\.\.Bc5/ }).check({ force: true });
  await page.getByRole('radio', { name: '15 moves' }).check();
  await page.getByRole('button', { name: /^Qe6/ }).click();
  await expect(page.getByText(/The line stops here because/)).toBeVisible();

  await page.getByRole('link', { name: 'Play it', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
  await move(page, 'a2', 'a3');
  await expect(page.getByRole('heading', { name: 'Not a3. The move is e4' })).toBeVisible();
  await move(page, 'e2', 'e4');
  await expect(page.getByText('Black played 1… e5')).toBeVisible();
  await page.getByRole('button', { name: 'Show the move' }).click();
  await expect(page.getByRole('heading', { name: 'The move is Nf3' })).toBeVisible();

  await page.getByRole('button', { name: 'Play Black instead' }).click();
  await expect(page.getByText('White played 1. e4')).toBeVisible();
});

test('finishing an opening line saves your progress', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings/vienna/play');
  const line = [
    ['e2', 'e4'],
    ['b1', 'c3'],
    ['f2', 'f4'],
    ['f4', 'e5'],
    ['d1', 'f3'],
  ];
  for (const [i, [from, to]] of line.entries()) {
    await expect(page.getByText(`Move ${i + 1} of 5`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
    await move(page, from!, to!);
  }
  await expect(page.getByRole('heading', { name: 'You know this line' })).toBeVisible();
  await page.reload();
  await page.goto('/#/openings');
  await expect(page.getByRole('link', { name: /Vienna Game/ })).toContainText('You know 1 of 3');
});

test('grandmaster games can be filtered, replayed and traced to a lesson', async ({ page }) => {
  await connect(page);
  await page.goto('/#/masters');
  await page.getByRole('link', { name: 'Alireza Firouzja' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Alireza Firouzja');
  await page.getByLabel('Opponent').fill('carlsen');
  await page
    .getByRole('link', { name: /^(Won|Lost|Drew).*Magnus Carlsen/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Forward' }).click();
  await expect(board(page)).toHaveAccessibleName(/after move 1/);

  await page.goto('/#/openings/najdorf');
  await page.getByRole('list').filter({ hasText: ' against ' }).getByRole('link').first().click();
  await page.getByRole('link', { name: 'Learn the Sicilian Najdorf' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sicilian Najdorf');
});

test('review lets you try moves, follow engine lines and return', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);
  // After 1. e4 e5 2. Qh5 Ke7, seen from Black's side.
  await page.goto('/#/games/00000000-0000-4000-8000-000000000001/4');
  await expect(page.getByRole('heading', { name: 'Ke7 is a blunder' })).toBeVisible();
  await expect(bar(page)).toHaveAccessibleName('Evaluation: White mates in 1');

  await page.getByRole('button', { name: 'Try another move' }).click();
  await expect(page.getByRole('heading', { name: 'Find something better than Ke7' })).toBeVisible();
  await tap(page, 'b8', true);
  await tap(page, 'c6', true);
  await expect(page.getByRole('heading', { name: /^Nc6 is (fine|the engine)/ })).toBeVisible({
    timeout: 60_000,
  });
  await move(page, 'f1', 'c4', true);
  await expect(board(page)).toHaveAccessibleName(/4P3|2B1P3/);
  await expect(page.getByRole('list', { name: 'Moves you’re trying' })).toHaveText(
    /2…\s*Nc6\s*3\.\s*Bc4/,
  );
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('button', { name: 'Nc6', exact: true }).first()).toHaveAttribute(
    'aria-current',
    'step',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Ke7 is a blunder' })).toBeVisible();

  await page.getByRole('button', { name: /^Play 3\. Qxe5#/ }).click();
  await expect(bar(page)).toHaveAccessibleName('Evaluation: White has won');
  await page.getByRole('button', { name: 'Back to the game' }).click();

  await page.getByRole('switch', { name: 'Show evaluation' }).uncheck();
  await expect(bar(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ke7 is a blunder' })).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
});

test('asks which piece a pawn becomes', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);
  await page.goto('/#/games/00000000-0000-4000-8000-000000000001/0');
  // March the h-pawn through to g8, seen from Black's side.
  const march = ['h2h4', 'g7g5', 'h4g5', 'h7h6', 'g5h6', 'b8c6', 'h6h7', 'e7e6'];
  for (const uci of march) await move(page, uci.slice(0, 2), uci.slice(2), true);
  const pick = async (choice: string) => {
    await tap(page, 'h7', true);
    await tap(page, 'g8', true);
    await page.getByRole('dialog').getByRole('button', { name: choice }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await pick('Cancel');
  await expect(board(page)).toHaveAccessibleName(/pppp1p1P/);
  await pick('Knight');
  await expect(page.getByRole('button', { name: 'hxg8=N' })).toBeVisible();
});

test('the board can be played with the keyboard alone', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);
  await page.goto('/#/games/00000000-0000-4000-8000-000000000001/0');
  await expect(board(page)).toBeVisible();
  await page.getByRole('button', { name: /^Move pieces with the keyboard/ }).focus();
  // The game is seen from Black's side, so the cursor starts on e7 and up means towards White.
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByText('f2, white pawn')).toBeAttached();
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('list', { name: 'Moves you’re trying' })).toHaveText(/1\.\s*f4/);
});

test('one speed filter applies everywhere and is remembered', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);
  await page.getByRole('checkbox', { name: 'Bullet' }).uncheck();
  await expect(page.getByText('Based on 2 analyzed games.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Based on 2 analyzed games.')).toBeVisible();
  await page.goto('/#/games');
  await expect(page.getByRole('link', { name: /opponent-2 / })).toBeVisible();
  await expect(page.getByRole('link', { name: /opponent-1 / })).toHaveCount(0);
  await page.goto('/#/train');
  await expect(page.getByText('2 positions ready')).toBeVisible();
  await page.goto('/#/openings');
  await expect(page.getByRole('row', { name: /^Kings Pawn/ })).toContainText('1');

  for (const name of ['Blitz', 'Daily']) await page.getByRole('checkbox', { name }).uncheck();
  await expect(page.getByRole('checkbox', { name: 'Rapid' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Daily' }).check();
  await page.getByRole('checkbox', { name: 'Rapid' }).uncheck();
  await page.goto('/#/train');
  await expect(page.getByRole('heading', { name: 'No daily games yet' })).toBeVisible();
});

test('keeps everything after a reload, even one in the middle of analysis', async ({
  page,
  errors,
}) => {
  await connect(page);
  await expect(page.getByRole('heading', { name: 'What to work on' })).toBeVisible();
  await page.reload();
  await waitForAnalysis(page);
  // WebKit reports the engine download that the reload cut short. It loaded afterwards, or the
  // analysis couldn't have finished.
  const cutShort = errors.filter((message) => message.endsWith('TypeError: Load failed'));
  for (const message of cutShort) errors.splice(errors.indexOf(message), 1);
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
      const sticksOut = await page.evaluate(async () => {
        // Boards take their new size a frame after the window does.
        for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
        const { scrollWidth, clientWidth } = document.documentElement;
        if (scrollWidth === clientWidth) return [];
        return [...document.querySelectorAll('main *')]
          .filter((element) => element.getBoundingClientRect().right > clientWidth + 1)
          .map((element) => `${element.tagName} ${element.className} ${element.textContent}`);
      });
      expect(sticksOut, `${name} scrolls sideways on a phone`).toEqual([]);
      await page.setViewportSize({ width: 1280, height: 800 });
    };
    await page.goto('/');
    await check('connect');
    await connect(page);
    await waitForAnalysis(page);
    const review = 'games/00000000-0000-4000-8000-000000000001/4';
    const master = 'masters/carlsen/1ci7ctlln9d';
    for (const route of [
      'coach',
      'games',
      review,
      'openings',
      'openings/italian',
      'openings/italian/play',
      'masters',
      master,
      'train',
      'settings',
    ]) {
      await page.goto(`/#/${route}`);
      if (route === review)
        await expect(page.getByRole('button', { name: /evaluated/ }).first()).toBeVisible();
      if (route === 'openings/italian')
        await expect(page.getByText(/tournament games/)).toBeVisible();
      if (route === master)
        await expect(page.getByRole('link', { name: 'Learn the Italian Game' })).toBeVisible();
      await check(route);
      if (route === 'train') {
        await page.getByRole('button', { name: 'Show the answer' }).click();
        await expect(page.getByRole('button', { name: /evaluated/ }).first()).toBeVisible();
        await check('train, answered');
      }
    }
  });
}
