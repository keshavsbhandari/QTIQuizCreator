import { defineConfig } from '@playwright/test';

// The film's captures: npm run build, then
// npx playwright test --config video/capture/playwright.config.ts (TALL=1 for the tall cut)
export default defineConfig({
  testDir: '.',
  testMatch: 'capture.spec.ts',
  timeout: 180_000,
  retries: 0,
  workers: 1,
  reporter: 'list',
});
