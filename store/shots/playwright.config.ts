import { defineConfig } from '@playwright/test';

// The Chrome Web Store screenshots: npm run build, then
// npx playwright test --config store/shots/playwright.config.ts
export default defineConfig({
  testDir: '.',
  testMatch: 'shots.spec.ts',
  timeout: 120_000,
  retries: 0,
  workers: 1,
  reporter: 'list',
});
