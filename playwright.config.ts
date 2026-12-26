import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // Each test runs several engines, so more would only compete for the same cores.
  workers: 1,
  use: {
    baseURL: 'http://localhost:4174',
    trace: 'on-first-retry',
    // A service worker's requests can't be answered by a test. One test turns it on by itself.
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    // Safari's engine. Runs in CI, or after `npx playwright install webkit`.
    ...(process.env.CI ? [{ name: 'webkit', use: devices['Desktop Safari'] }] : []),
  ],
  webServer: {
    command: 'npm run build && npx vite preview --port 4174 --strictPort --bypass-lock',
    url: 'http://localhost:4174',
    reuseExistingServer: false,
  },
});
