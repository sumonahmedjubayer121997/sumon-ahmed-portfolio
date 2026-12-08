import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/**/*.test.{ts,tsx}', 'apps/compute/**/*.test.ts', 'apps/web/**/*.test.{ts,tsx}'],
    // Database tests share one Postgres server and each creates its own database; run files one at a time.
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
