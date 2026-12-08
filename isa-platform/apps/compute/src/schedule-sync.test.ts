import { readFileSync } from 'node:fs';
import { COLLECTION_SCHEDULE } from '@isa/domain';
import { describe, expect, it } from 'vitest';

describe('collection schedule', () => {
  it('the workflow cron matches the schedule the API uses to judge staleness', () => {
    const workflow = readFileSync(new URL('../../../.github/workflows/collect.yml', import.meta.url), 'utf8');
    const crons = [...workflow.matchAll(/cron:\s*'([^']+)'/g)].map((m) => m[1]);
    expect(crons).toEqual([COLLECTION_SCHEDULE.cron]);
  });
});
