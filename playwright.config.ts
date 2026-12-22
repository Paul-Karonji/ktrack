import { defineConfig } from '@playwright/test';

/** Uses the Chrome already installed, so no browser is downloaded. */
export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/stack.ts',
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:3600',
    channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
    viewport: { width: 375, height: 812 },
    screenshot: 'only-on-failure',
  },
});
