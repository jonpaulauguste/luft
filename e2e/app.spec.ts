import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { connect, expect, serveGames, test, GAMES } from './fixtures';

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
  await expect(page.getByRole('img', { name: 'Evaluation hidden for now' })).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.getByText('Best moves here')).toHaveCount(0);

  // Look at how the position came about. That gives nothing away, and the board is locked.
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { name: 'After 3. Qh5' })).toBeVisible();
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'After 2… Nc6' })).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  await move(page, 'd1', 'h5');
  await expect(page.getByRole('heading', { name: 'After 2… Nc6' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Find a better move for White' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Forward' })).toBeDisabled();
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
  await page.getByRole('radio', { name: /^4\.\.\.Bc5 24/ }).check({ force: true });
  await page.getByRole('radio', { name: '15 moves', exact: true }).check();
  await expect(
    page.getByRole('list', { name: 'Moves', exact: true }).getByRole('button'),
  ).toHaveCount(30);
  await page.getByRole('radio', { name: '25 moves', exact: true }).check();

  await page.getByRole('link', { name: 'Play it', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
  await move(page, 'g2', 'g4');
  await expect(page.getByRole('heading', { name: 'Not g4. The move is e4' })).toBeVisible({
    timeout: 60_000,
  });
  await move(page, 'e2', 'e4');
  await expect(page.getByText('Black played 1… e5')).toBeVisible();
  await page.getByRole('button', { name: 'Show the move' }).click();
  await expect(page.getByRole('heading', { name: 'The move is Nf3' })).toBeVisible();

  await page.getByRole('button', { name: 'Play Black instead' }).click();
  await expect(page.getByText('White played 1. e4')).toBeVisible();
});

test('a line can be finished, then played on against the engine', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings/vienna/play');
  await page.getByRole('radio', { name: '10 moves' }).check();
  const line = 'e2e4 b1c3 f2f4 f4e5 d1f3 d2d3 b2c3 f1e2 f3g3 c3c4'.split(' ');
  for (const [i, uci] of line.entries()) {
    await expect(page.getByText(`Move ${i + 1} of 10`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
    if (i === 5) await expect(page.getByText(/this follows Rapport–Abdusattorov/)).toBeVisible();
    await move(page, uci.slice(0, 2), uci.slice(2));
  }
  await expect(page.getByRole('heading', { name: 'You know this line' })).toBeVisible();

  await page.getByRole('button', { name: 'Play on from here' }).click();
  await page.getByRole('slider', { name: /^Strength/ }).press('Home');
  await page.getByRole('button', { name: 'Start the game' }).click();
  await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
  const moves = page.getByRole('list', { name: 'Moves' }).getByRole('button');
  await move(page, 'e1', 'd1');
  await expect(moves).toHaveCount(22, { timeout: 60_000 });
  await page.getByRole('button', { name: 'Take back' }).click();
  await expect(moves).toHaveCount(20);
  // Moving into check isn't allowed, so nothing happens.
  await move(page, 'e1', 'd2');
  await expect(moves).toHaveCount(20);
  await move(page, 'e1', 'f2');
  await expect(moves).toHaveCount(22, { timeout: 60_000 });
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { name: 'Looking back' })).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
  await page.getByRole('button', { name: 'End and review' }).click();
  await expect(page.getByRole('heading', { name: 'Where you went wrong' })).toBeVisible();
  await expect(page.getByRole('img', { name: /^Your win chance over the game/ })).toBeVisible({
    timeout: 60_000,
  });
  await expect(bar(page)).toBeVisible();

  await page.reload();
  await page.goto('/#/openings');
  await expect(page.getByRole('link', { name: /Vienna Game/ })).toContainText('You know 1 of 4');
});

test('a lesson for Black lets the board open, then takes your move', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings/najdorf/play');
  await expect(page.getByText('White played 1. e4')).toBeVisible();
  await move(page, 'c7', 'c5', true);
  await expect(page.getByText('White played 2. Nf3')).toBeVisible();
});

test('an engine judges moves once a line follows one game', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings/vienna/play');
  await page.getByRole('radio', { name: '10 moves' }).check();
  for (const [i, uci] of ['e2e4', 'b1c3', 'f2f4', 'f4e5', 'd1f3'].entries()) {
    await expect(page.getByText(`Move ${i + 1} of 10`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
    await move(page, uci.slice(0, 2), uci.slice(2));
  }
  await expect(page.getByText('Black played 5… f5')).toBeVisible();
  // Gives away the queen.
  await move(page, 'f3', 'f5');
  await expect(page.getByRole('heading', { name: 'Not Qxf5. The move is d3' })).toBeVisible({
    timeout: 60_000,
  });
});

test('a line carries on after another good move', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings/kings-indian/play');
  await page.getByRole('radio', { name: '15 moves' }).check();
  const line = 'g8f6 g7g6 f8g7 d7d6 e8g8 e7e5 b8c6 c6e7 a7a5 a8a5 f6e8'.split(' ');
  for (const [i, uci] of line.entries()) {
    await expect(page.getByText(`Move ${i + 1} of 15`)).toBeVisible();
    await expect(page.getByText(`White played ${i + 1}.`)).toBeVisible();
    await move(page, uci.slice(0, 2), uci.slice(2), true);
  }
  await expect(page.getByText('White played 12. Nd2')).toBeVisible();
  // Even with the line's move on the board, yours is weighed on its merits.
  await page.getByRole('button', { name: 'Show the move' }).click();
  await expect(page.getByRole('heading', { name: 'The move is Ra8' })).toBeVisible();
  await move(page, 'f7', 'f5', true);
  await expect(page.getByRole('heading', { name: 'f5 is fine too' })).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText(/^The best move was |^It’s the engine’s first choice/)).toBeVisible({
    timeout: 60_000,
  });
  // Your move stays, and the engine answers it.
  await expect(page.getByText(/^White played 13\./)).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { name: 'After 12… f5' })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { name: 'After 12. Nd2' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText(/^White played 13\./)).toBeVisible();
  await page.getByRole('button', { name: 'Take back f5' }).click();
  await expect(page.getByText('White played 12. Nd2')).toBeVisible();
  await move(page, 'a5', 'a8', true);
  await expect(page.getByText('White played 13. Ba3')).toBeVisible();
});

test('free play names what you play, answers it and shows where it went wrong', async ({
  page,
}) => {
  await connect(page);
  await page.goto('/#/train/openings');
  await page.getByRole('link', { name: 'Free play' }).click();
  const strength = page.getByRole('slider', { name: /^Strength/ });
  await strength.press('End');
  await page.getByRole('radio', { name: 'Black' }).check();
  await page.getByRole('button', { name: 'Start the game' }).click();
  await expect(page.getByRole('heading', { name: 'Your move as Black' })).toBeVisible();
  await expect(page.getByText(/^Strong players have reached this position in/)).toBeVisible();

  await page.getByRole('button', { name: 'Start over' }).click();
  await expect(strength).toHaveValue('3190');
  await page.getByRole('radio', { name: 'White' }).check();
  await page.getByRole('button', { name: 'Start the game' }).click();
  const moves = page.getByRole('list', { name: 'Moves' }).getByRole('button');
  await move(page, 'e2', 'e4');
  await expect(moves).toHaveCount(2);
  await expect(bar(page)).toHaveCount(0);
  // Gives away a bishop, whatever the board replied.
  await move(page, 'f1', 'a6');
  await expect(page.getByText(/^Past what strong players usually play/)).toBeVisible();
  await expect(moves).toHaveCount(4, { timeout: 60_000 });
  await page.getByRole('button', { name: 'End and review' }).click();
  await expect(page.getByText(/You left the usual paths with 2\. Ba6/)).toBeVisible();
  const slip = page.getByRole('button', { name: /2\. Ba6 \d+% to \d+%/ });
  await expect(slip).toBeVisible({ timeout: 60_000 });
  await slip.click();
  await expect(board(page)).toHaveAccessibleName(/ b KQkq /);
  await expect(page.getByRole('heading', { name: /^Ba6 is a (blunder|mistake)$/ })).toBeVisible();
  // The best moves come before the list of mistakes, and the board stays put while you scroll.
  const best = page.getByRole('heading', { name: 'Best moves here' });
  const wrong = page.getByRole('heading', { name: 'Where you went wrong' });
  expect((await best.boundingBox())!.y).toBeLessThan((await wrong.boundingBox())!.y);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect(page.locator('.sheet cg-board')).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Play on from this position' }).click();
  await expect(moves).toHaveCount(4, { timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
});

test('a finished line shows the moves you tried and what they cost', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings/vienna/play');
  await page.getByRole('radio', { name: '10 moves' }).check();
  const line = 'e2e4 b1c3 f2f4 f4e5 d1f3 d2d3 b2c3 f1e2 f3g3 c3c4'.split(' ');
  for (const [i, uci] of line.entries()) {
    await expect(page.getByText(`Move ${i + 1} of 10`)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your move as White' })).toBeVisible();
    if (i === 5) {
      await expect(page.getByText('Black played 5… f5')).toBeVisible();
      await move(page, 'f3', 'f5');
      await expect(page.getByRole('heading', { name: 'Not Qxf5. The move is d3' })).toBeVisible({
        timeout: 60_000,
      });
    }
    await move(page, uci.slice(0, 2), uci.slice(2));
  }
  await expect(page.getByRole('heading', { name: 'Where you went wrong' })).toBeVisible();
  const slip = page.getByRole('button', { name: /6\. Qxf5 \d+% to \d+%/ });
  await expect(slip).toBeVisible();
  await expect(page.getByText(/^You tried this first\. Loses your queen/)).toBeVisible();
  await slip.click();
  await expect(board(page)).toHaveAccessibleName(/3pPQ2/);
  await page.keyboard.press('ArrowLeft');
  await expect(board(page)).toHaveAccessibleName(/3pPp2/);
});

test('practice lets you change lines and openings on the way', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings/kings-indian/play');
  const lines = page.getByRole('combobox', { name: 'Line' });
  await expect(lines.locator('option:checked')).toHaveText('Main line: the Bayonet Attack');
  await page.getByRole('button', { name: 'Skip this line' }).click();
  await expect(lines.locator('option:checked')).toHaveText('Classical with 7...Na6');
  await lines.selectOption('Main line: the Bayonet Attack');

  await expect(page.getByText('White played 1. d4')).toBeVisible();
  await move(page, 'g8', 'f6', true);
  await expect(page.getByText('White played 2. c4')).toBeVisible();
  await move(page, 'e7', 'e6', true);
  await expect(page.getByRole('heading', { name: 'e6 is the Nimzo-Indian Defence' })).toBeVisible();
  await expect(page.getByText('White played 3. Nc3')).toBeVisible();
  await page.getByRole('button', { name: 'Take back e6' }).click();
  await expect(page.getByText('White played 2. c4')).toBeVisible();
  await move(page, 'g7', 'g6', true);
  for (const [i, uci] of ['f8g7', 'd7d6', 'e8g8', 'e7e5'].entries()) {
    await expect(page.getByText(`White played ${i + 3}.`)).toBeVisible();
    await move(page, uci.slice(0, 2), uci.slice(2), true);
  }
  // A move from a sibling line takes you there instead of back.
  await expect(page.getByText('White played 7. O-O')).toBeVisible();
  await move(page, 'b8', 'a6', true);
  await expect(page.getByRole('heading', { name: 'Na6 is another line' })).toBeVisible();
  await expect(lines.locator('option:checked')).toHaveText('Classical with 7...Na6');
  await expect(page.getByText('White played 8. Be3')).toBeVisible();
});

test('your repertoire decides what comes up for review', async ({ page }) => {
  const slip = { sans: ['e4', 'e5', 'Nc3', 'Nf6', 'a3', 'd5'], color: 'white', result: 'win' };
  await serveGames(page, [slip, slip, slip]);
  await connect(page);
  await waitForAnalysis(page);
  await page.goto('/#/openings');
  await page.getByRole('button', { name: 'Add Vienna Game' }).click();
  await page.getByRole('link', { name: 'Review your openings' }).click();
  await expect(page.getByText('1 of 2.')).toBeVisible();
  await expect(page.getByText('you left the lesson here in 3 games')).toBeVisible();
  await move(page, 'h2', 'h4');
  await expect(page.getByRole('heading', { name: 'h4 isn’t it' })).toBeVisible();
  await move(page, 'f2', 'f4');
  await expect(page.getByRole('heading', { name: 'f4 is the lesson’s move' })).toBeVisible();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await expect(page.getByText('2 of 2.')).toBeVisible();
  await expect(page.getByText('This line is new to you.')).toBeVisible();

  // The miss comes back later, so only the new line is left. The choice survives a reload.
  await page.reload();
  await expect(page.getByText('1 of 1.')).toBeVisible();
  await page.goto('/#/openings/vienna');
  await page.getByRole('checkbox', { name: 'I play this with White' }).uncheck();
  await page.goto('/#/openings');
  await expect(page.getByRole('button', { name: 'Add Vienna Game' })).toBeVisible();
});

test('progress is drawn, and readable as a table', async ({ page }) => {
  await connect(page);
  await waitForAnalysis(page);
  await page.getByRole('link', { name: 'See your progress over time' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your progress');
  const rapid = page
    .getByRole('figure')
    .filter({ has: page.getByRole('heading', { name: 'Rapid' }) });
  await expect(rapid.getByRole('img')).toHaveAccessibleName(/^Rapid, from 1000 to 1000/);
  await rapid.getByText('Show as a table').click();
  await expect(rapid.getByRole('row').nth(1)).toContainText('1000');
  await page.getByRole('checkbox', { name: 'Bullet' }).uncheck();
  await expect(page.getByRole('heading', { name: 'Bullet' })).toHaveCount(0);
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

test('on a phone the board fills the width and fits above the menu', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  const page = await context.newPage();
  await serveGames(page);
  await connect(page);
  await waitForAnalysis(page);
  const menu = page.getByRole('navigation', { name: 'Main' });
  for (const route of [
    'openings/italian',
    'openings/italian/play',
    'train',
    'masters/carlsen/1ci7ctlln9d',
    'games/00000000-0000-4000-8000-000000000001/4',
  ]) {
    await page.goto(`/#/${route}`);
    const board = page.locator('cg-board');
    // Squares are whole screen pixels, so up to a pixel per square is left over, half on each side.
    await expect
      .poll(async () => (await board.boundingBox())?.width, route)
      .toBeGreaterThanOrEqual(384);
    const { x, y, width, height } = (await board.boundingBox())!;
    expect(x).toBeCloseTo((390 - width) / 2);
    const pill = (await menu.boundingBox())!;
    expect(y + height, `${route} fits`).toBeLessThanOrEqual(pill.y);
  }
  // A tap on the piece, then on its square: 3.Nc3 instead of the game's move.
  await page.getByRole('button', { name: 'Try another move' }).click();
  const box = (await page.locator('cg-board').boundingBox())!;
  const tap = (file: number, rank: number) =>
    page.touchscreen.tap(
      box.x + ((file + 0.5) * box.width) / 8,
      box.y + ((rank + 0.5) * box.height) / 8,
    );
  await tap(3, 1);
  await tap(3, 2);
  await expect(page.getByRole('button', { name: 'Back to the game' })).toBeVisible();
  await expect(page.getByText(/d6/).first()).toBeVisible();

  await menu.getByRole('link', { name: 'Masters' }).tap();
  await expect(menu.getByRole('link', { name: 'Masters' })).toHaveAttribute('aria-current', 'page');
  await expect(menu.getByText('Masters')).toBeInViewport();
  await context.close();
});

test('the side menu peeks open over the page, and can stay open', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings/italian');
  const board = page.locator('cg-board');
  // The engine's first answer means the board has settled.
  await expect(page.getByRole('img', { name: /^Evaluation:/ })).toBeVisible();
  const before = await board.boundingBox();
  expect(before).not.toBeNull();
  /** Whether the menu covers a spot that only the open menu reaches. */
  const inMenu = () =>
    page.evaluate(
      () => !!document.elementFromPoint(120, 200)?.closest('header:has([aria-label="Main"])'),
    );
  expect(await inMenu()).toBe(false);

  await page.mouse.move(30, 200);
  await expect.poll(inMenu).toBe(true);
  expect(await board.boundingBox()).toEqual(before);
  await page.keyboard.press('Escape');
  await expect.poll(inMenu).toBe(false);
  await page.mouse.move(700, 500);
  await page.mouse.move(30, 200);
  await expect.poll(inMenu).toBe(true);
  await page.mouse.move(700, 500);
  await expect.poll(inMenu).toBe(false);

  await page.getByRole('link', { name: 'Settings' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Keep open' })).toBeFocused();
  await expect.poll(inMenu).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Fold menu' })).toBeVisible();
  await expect.poll(inMenu).toBe(true);
  expect((await board.boundingBox())!.x).toBeGreaterThan(before!.x);
  await page.reload();
  await expect(board).toBeVisible();
  await expect.poll(inMenu).toBe(true);
  await page.getByRole('button', { name: 'Fold menu' }).click();
  await page.mouse.move(700, 500);
  await expect.poll(inMenu).toBe(false);
});

test('going back from an opening shows the side you came from', async ({ page }) => {
  await connect(page);
  await page.goto('/#/openings');
  await page.getByRole('radio', { name: 'With Black' }).check();
  await page.getByRole('link', { name: /Sicilian Najdorf/ }).click();
  await page.getByRole('link', { name: 'All openings' }).click();
  await expect(page.getByRole('radio', { name: 'With Black' })).toBeChecked();
  await expect(page.getByRole('link', { name: /Sicilian Najdorf/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'With Black' })).toBeChecked();
});

test('can be saved to a home screen with its own icon', async ({ page }) => {
  await page.goto('/');
  const icons = await page.evaluate(async () => {
    const link = (rel: string) =>
      document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)!.href;
    const manifest = (await (await fetch(link('manifest'))).json()) as { icons: { src: string }[] };
    const sources = manifest.icons.map(({ src }) => new URL(src, link('manifest')).href);
    return Promise.all(
      [link('apple-touch-icon'), ...sources].map(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return image.naturalWidth;
      }),
    );
  });
  expect(icons).toEqual([180, 192, 512, 512]);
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

test('visitors can read about privacy and get the code before entering a name', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Source code' })).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\//,
  );
  await page.getByRole('link', { name: 'Privacy' }).click();
  const heading = page.getByRole('heading', { name: 'Your games stay with you' });
  await expect(heading).toBeVisible();
  expect((await heading.boundingBox())!.x).toBeGreaterThanOrEqual(16);
  await page.getByRole('link', { name: 'Back to Luft' }).click();
  await expect(page.getByLabel('Your chess.com username')).toBeVisible();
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
    await page.goto('/#/privacy');
    await expect(page.getByRole('heading', { name: 'Privacy', level: 1 })).toBeVisible();
    await check('privacy before connecting');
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
      'train/stop',
      'train/openings',
      'train/free',
      'progress',
      'settings',
      'privacy',
    ]) {
      await page.goto(`/#/${route}`);
      if (route === review)
        await expect(page.getByRole('button', { name: /evaluated/ }).first()).toBeVisible();
      if (route === 'openings/italian')
        await expect(page.getByText(/tournament games/)).toBeVisible();
      if (route === 'train/openings')
        await expect(page.getByText(/^\d+ of \d+\.$|Nothing to review yet/)).toBeVisible();
      if (route === master)
        await expect(page.getByRole('link', { name: 'Learn the Italian Game' })).toBeVisible();
      await check(route);
      if (route === 'coach') {
        await page.mouse.move(30, 200);
        await expect(page.getByRole('button', { name: 'Keep open' })).toBeInViewport();
        await page.waitForTimeout(250);
        await check('menu open');
        await page.getByRole('button', { name: 'Keep open' }).click();
        await check('menu pinned');
        await page.getByRole('button', { name: 'Fold menu' }).click();
        await page.mouse.move(700, 500);
      }
      if (route === 'train') {
        await page.getByRole('button', { name: 'Show the answer' }).click();
        await expect(page.getByRole('button', { name: /evaluated/ }).first()).toBeVisible();
        await check('train, answered');
      }
      if (route === 'train/free') {
        await page.getByRole('button', { name: 'Start the game' }).click();
        await move(page, 'f2', 'f3');
        const moves = page.getByRole('list', { name: 'Moves' }).getByRole('button');
        await expect(moves).toHaveCount(2, { timeout: 60_000 });
        await page.getByText('Change the strength').click();
        await check('free play, playing');
        await move(page, 'g2', 'g4');
        await page.getByRole('button', { name: 'End and review' }).click();
        await expect(page.getByRole('img', { name: /^Your win chance over/ })).toBeVisible({
          timeout: 60_000,
        });
        await check('free play, over');
      }
      if (route === 'openings/italian') {
        await page.getByRole('list', { name: 'Moves' }).getByRole('button').last().click();
        await page.getByRole('button', { name: 'Play on from here' }).click();
        await check('play on, setup');
        await page.getByRole('button', { name: 'Start the game' }).click();
        await check('play on, playing');
        await expect(page.getByRole('button', { name: 'Take back' })).toBeVisible();
        await page.getByRole('button', { name: 'Start over' }).click();
      }
    }
  });
}

const QUIET = 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6';
const GIVES_A_BISHOP = {
  sans: `${QUIET} Bxh6 gxh6`.split(' '),
  color: 'white',
  result: 'resigned',
};

test('your own moves come back as a choice between playing and stopping', async ({ page }) => {
  await serveGames(page, Array(5).fill(GIVES_A_BISHOP));
  await connect(page);
  await expect(page.getByText('Based on 5 analyzed games.')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('link', { name: 'Practice stopping in time' }).click();
  const question = page.getByRole('heading', { name: /: play it or stop\?$/ });
  for (let i = 0; i < 10; i++) {
    await expect(question).toBeVisible();
    await expect(bar(page)).toHaveCount(0);
    const bad = (await question.textContent())!.startsWith('Bxh6');
    // Right about all but the first.
    await page.keyboard.press(bad === i > 0 ? 's' : 'p');
    const answer = bad ? /Bxh6 is a (mistake|blunder)$/ : /(is good|was fine)$/;
    await expect(page.getByRole('heading', { name: answer })).toBeVisible();
    // The way on has the focus, so Enter is enough.
    await page.keyboard.press('Enter');
  }
  await expect(page.getByRole('heading', { name: 'You were right about 9 of 10' })).toBeVisible();
  await page.getByRole('button', { name: 'Start another round' }).click();
  await expect(question).toBeVisible();
});

test('opens without a connection once it has been visited', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await context.newPage();
  await page.goto('/');
  await expect(page.getByLabel('Your chess.com username')).toBeVisible();
  await page.waitForFunction(async () => {
    const kept = await (await caches.open('luft-1')).keys();
    return kept.some(({ url }) => url.endsWith('.js')) && kept.some(({ url }) => url.endsWith('/'));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByLabel('Your chess.com username')).toBeVisible();
  await context.close();
});

test('checking for new games says what it found', async ({ page }) => {
  await serveGames(page, GAMES.slice(0, 2));
  await connect(page);
  await page.getByRole('link', { name: 'Games' }).first().click();
  const check = page.getByRole('button', { name: 'Check for new games' });
  await check.click();
  await expect(page.getByText('No new games yet.')).toBeVisible();
  await serveGames(page);
  await check.click();
  await expect(page.getByText('1 new game added.')).toBeVisible();
  await expect(page.getByRole('link', { name: /opponent-3 / })).toBeVisible();
});
