import { test as base, type Page } from '@playwright/test';

interface GameSpec {
  sans: readonly string[];
  color: string;
  result: string;
}

export const GAMES = [
  { sans: ['e4', 'e5', 'Qh5', 'Ke7', 'Qxe5#'], color: 'black', result: 'checkmated' },
  { sans: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'], color: 'black', result: 'checkmated' },
  {
    sans: ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'a3', 'Nxh5'],
    color: 'white',
    result: 'resigned',
  },
] as const;

function movetext(sans: readonly string[]) {
  return sans
    .map(
      (san, i) => `${Math.floor(i / 2) + 1}${i % 2 ? '...' : '.'} ${san} {[%clk 0:09:${59 - i}]}`,
    )
    .join(' ');
}

const monthOf = (games: readonly GameSpec[]) => ({
  games: games.map(({ sans, color, result }, i) => {
    const you = { username: 'Sample', rating: 1000, result };
    const them = { username: `opponent-${i + 1}`, rating: 1010, result: 'win' };
    return {
      uuid: `00000000-0000-4000-8000-00000000000${i + 1}`,
      url: `https://www.chess.com/game/live/${i + 1}`,
      pgn: `[Event "Live Chess"]\n\n${movetext(sans)} *\n`,
      end_time: 1_767_225_600 + i * 3600,
      time_control: i === 0 ? '60' : '600',
      // The first game is bullet, so tests can filter it out.
      time_class: i === 0 ? 'bullet' : 'rapid',
      rules: 'chess',
      eco: 'https://www.chess.com/openings/Kings-Pawn-Opening-1...e5',
      white: color === 'white' ? you : them,
      black: color === 'black' ? you : them,
    };
  }),
});

export async function serveGames(page: Page, games: readonly GameSpec[] = GAMES) {
  await page.route('**/api/chesscom/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    if (!path.includes('/sample/')) return route.fulfill({ status: 404, json: {} });
    if (path.endsWith('/archives')) {
      return route.fulfill({ json: { archives: ['https://x/player/sample/games/2026/01'] } });
    }
    return route.fulfill({ json: monthOf(games) });
  });
}

export async function connect(page: Page, name = 'Sample') {
  await page.goto('/');
  await page.getByLabel('Your chess.com username').fill(name);
  await page.getByRole('button', { name: 'Get my games' }).click();
}

/** Fails any test in which the page logs an error, which includes blocked content. */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        // The browser logs failed requests by itself. Tests cause those on purpose.
        if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
          errors.push(message.text());
        }
      });
      await use(errors);
      if (errors.length) throw new Error(`The page logged errors:\n${errors.join('\n')}`);
    },
    { auto: true },
  ],
});
export { expect } from '@playwright/test';
