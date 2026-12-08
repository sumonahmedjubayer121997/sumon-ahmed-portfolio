import { defineConfig } from '@playwright/test';

// Visual regression for the charts (guide chapter 28): every chart story, fixed data, animation off, both
// themes, compared with a committed screenshot. Baselines are Linux, as CI is; update them only on Linux:
//   npm run build-storybook && npm run test:visual -- --update-snapshots
// and review every changed image before committing it. An auto-accepted diff is a test that stopped testing.
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: 'tests/visual',
  snapshotPathTemplate: '{testDir}/__screenshots__/{arg}-{platform}{ext}',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never', outputFolder: 'playwright-report/visual' }]] : 'list',
  outputDir: 'test-results/visual',
  expect: {
    // Strict on purpose: a changed dash pattern on two cells is a few hundred pixels. A looser ratio let exactly
    // that through when this was written.
    toHaveScreenshot: { maxDiffPixels: 40, threshold: 0.15, animations: 'disabled', caret: 'hide' },
  },
  use: {
    baseURL: 'http://127.0.0.1:6007',
    viewport: { width: 900, height: 700 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    trace: 'off',
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  webServer: {
    command: 'node scripts/serve-static.mjs packages/ui/storybook-static 6007',
    url: 'http://127.0.0.1:6007/index.json',
    reuseExistingServer: !process.env.CI,
  },
});
