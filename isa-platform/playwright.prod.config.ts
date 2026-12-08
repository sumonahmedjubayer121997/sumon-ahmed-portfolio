import { defineConfig } from '@playwright/test';
import base from './playwright.e2e.config';

// The same end-to-end test and audit, against the deployment artifacts rather than the dev server: the bundled
// functions, the built pages and the security headers (including the Content Security Policy, whose violations
// would show as console errors and fail the critical path). Closest thing to a preview deployment without one.
//   npm run test:e2e:prod
const PORT = 5198;

export default defineConfig({
  ...base,
  outputDir: 'test-results/e2e-prod',
  // The installable-app tests need the service worker, which only production builds have.
  testMatch: ['e2e/**/*.spec.ts', 'audit/**/*.spec.ts', 'pwa/**/*.spec.ts'],
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  webServer: {
    command: `node --env-file-if-exists=.env scripts/serve-vercel.mjs ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
