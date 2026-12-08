import { createSql } from '@isa/db';
import { FIXTURE_PORTFOLIO, loadFixturePolicy, loadFixturePortfolio } from '@isa/db/fixtures';
import { createTestDatabase, hasTestDatabase, type TestDatabase } from '@isa/db/testing';
import type { ApiResponse, OverviewData } from '@isa/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeAll } from '../../compute/src/compute';
import type { Context } from './context';
import * as endpoints from './endpoints';
import { health } from './health';
import { createSessionCookie } from './session';

const env = { APP_PASSWORD: 'correct horse battery', SESSION_SECRET: 'x'.repeat(40) };
const FRESH = new Date('2026-12-07T18:00:00Z');
const ctx =
  (sql: Context['sql'], now = FRESH) =>
  () => ({ sql, env, now: () => now, buildVersion: 'test' });
const check = async (sql: Context['sql'], now = FRESH) => {
  const res = await health(new Request('http://localhost/api/health'), ctx(sql, now));
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};

describe('health without a database', () => {
  it('is down, a 503, and says nothing more to an unauthenticated caller', async () => {
    const offline = createSql('postgres://postgres:postgres@127.0.0.1:1/none', { max: 1 });
    expect(await check(offline)).toEqual({ status: 503, body: { status: 'down' } });
    await offline.end();
  });
});

describe.skipIf(!hasTestDatabase)('health and the failing-collection signal (real Postgres)', () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  afterAll(() => db?.drop());

  const failedRun = (at: string) =>
    db.sql`insert into ingest_runs (kind, status, started_at, finished_at, error)
           values ('collect', 'failed', ${at}, ${at}, 'UpstreamError: 401 unauthorised')`;
  const okRun = (at: string) =>
    db.sql`insert into ingest_runs (kind, status, started_at, finished_at) values ('collect', 'ok', ${at}, ${at})`;

  it('is degraded before anything has been collected', async () => {
    const { status, body } = await check(db.sql);
    expect(status).toBe(503);
    expect(body.reasons).toEqual(['nothing collected yet']);
  });

  it('is ok on fresh data, and reveals only timestamps and counts', async () => {
    const ids = await loadFixturePortfolio(db.sql, FIXTURE_PORTFOLIO, 300);
    await loadFixturePolicy(db.sql, { [ids[0]!]: 0.7, [ids[1]!]: 0.15, [ids[2]!]: 0.15 });
    await computeAll(db.sql, { codeVersion: 'health' });
    await okRun('2026-12-07T16:37:00Z');
    const { status, body } = await check(db.sql);
    expect(status).toBe(200);
    expect(Object.keys(body).sort()).toEqual(
      ['checkedAt', 'consecutiveFailures', 'hoursBehindSchedule', 'latestSnapshot', 'reasons', 'status'].sort(),
    );
    expect(body).toMatchObject({ status: 'ok', hoursBehindSchedule: 0, consecutiveFailures: 0 });
  });

  it('one failed collection is not news: still ok', async () => {
    await failedRun('2026-12-07T17:05:00Z');
    expect((await check(db.sql)).status).toBe(200);
  });

  it('two in a row is a pattern: degraded, and every screen says so before the data counts as stale', async () => {
    await failedRun('2026-12-07T17:15:00Z');
    const { status, body } = await check(db.sql);
    expect(status).toBe(503);
    expect(body.reasons).toEqual(['the last 2 collections failed']);
    const res = await endpoints.overview(
      new Request('http://localhost/api/overview', {
        headers: { cookie: createSessionCookie(env.SESSION_SECRET, FRESH).split(';')[0]! },
      }),
      ctx(db.sql)(),
    );
    const { meta } = (await res.json()) as ApiResponse<OverviewData>;
    expect(meta).toMatchObject({ failingRuns: 2, stale: false, sample: false });
  });

  it('a successful collection clears it', async () => {
    await okRun('2026-12-07T17:30:00Z');
    expect((await check(db.sql)).status).toBe(200);
  });

  it('is degraded once the data falls behind the schedule', async () => {
    const { status, body } = await check(db.sql, new Date('2026-12-08T12:00:00Z'));
    expect(status).toBe(503);
    expect(body.reasons).toEqual(['behind the collection schedule']);
    expect(body.hoursBehindSchedule).toBe(16.4); // since the 19:37 run that never came
  });
});
