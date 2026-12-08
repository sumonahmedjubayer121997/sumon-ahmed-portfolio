import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// The one end-to-end test (tests/e2e) and the accessibility audit (tests/audit), against the running app and a
// database holding the sample data:
//   npm run db:migrate && npm run db:seed:sample && npm run compute && npm run test:e2e
// The app reads DATABASE_URL, APP_PASSWORD and SESSION_SECRET from the environment, else from .env.
const fromDotenv = (name: string): string | undefined => {
  if (process.env[name] || !existsSync('.env')) return process.env[name];
  const line = readFileSync('.env', 'utf8')
    .split('\n')
    .find((l) => l.startsWith(`${name}=`));
  return line?.slice(name.length + 1).replace(/^["']|["']$/g, '');
};
process.env.APP_PASSWORD = fromDotenv('APP_PASSWORD');
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
// Set E2E_PORT to the port of a dev server you already have running to reuse it (only one may run at a time).
const PORT = Number(process.env.E2E_PORT ?? 5199);

export default defineConfig({
  testDir: 'tests',
  testMatch: ['e2e/**/*.spec.ts', 'audit/**/*.spec.ts'],
  fullyParallel: false,
  workers: 1,
  retries: 0, // a flaky end-to-end test gets fixed, not retried until it passes
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/e2e' }]] : 'list',
  outputDir: 'test-results/e2e',
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 900 },
    reducedMotion: 'reduce',
    trace: process.env.CI ? 'retain-on-failure' : 'off',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: {
    command: `npm run dev -w apps/web -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
