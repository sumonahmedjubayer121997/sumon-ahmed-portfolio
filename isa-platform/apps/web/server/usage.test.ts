import { createTestDatabase, hasTestDatabase, type TestDatabase } from '@isa/db/testing';
import type { ApiError, UsageData } from '@isa/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Context } from './context';
import * as endpoints from './endpoints';
import { createSessionCookie } from './session';

const env = { APP_PASSWORD: 'correct horse battery', SESSION_SECRET: 'x'.repeat(40) };
const NOW = new Date('2026-12-07T18:00:00Z');

describe.skipIf(!hasTestDatabase)('self-observation (real Postgres)', () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  afterAll(() => db?.drop());
  const ctx = (): Context => ({ sql: db.sql, env, now: () => NOW, buildVersion: 'test' });
  const call = (method: string, body?: unknown, signedIn = true) =>
    endpoints.usage(
      new Request('http://localhost/api/usage', {
        method,
        headers: signedIn ? { cookie: createSessionCookie(env.SESSION_SECRET, NOW).split(';')[0]! } : {},
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
      ctx(),
    );

  it('counts screen openings per day, only for known screens and only when signed in', async () => {
    expect((await call('POST', { screen: 'Risk' })).status).toBe(204);
    expect((await call('POST', { screen: 'Risk' })).status).toBe(204);
    expect((await call('POST', { screen: 'Holding detail' })).status).toBe(204);
    const bad = await call('POST', { screen: 'SGLB.L' });
    expect(bad.status).toBe(400);
    expect(((await bad.json()) as ApiError).error.code).toBe('BAD_REQUEST');
    expect((await call('POST', { screen: 'Risk' }, false)).status).toBe(401);
  });

  it('lists every screen and every alert rule, including the ones never used, most used first', async () => {
    await db.sql`insert into alerts (rule, severity, message) values ('drift_band', 'warn', 'x'), ('drift_band', 'warn', 'y')`;
    const { data } = (await (await call('GET')).json()) as { data: UsageData };
    expect(data.screens[0]).toEqual({ screen: 'Risk', views: 2, lastOpened: '2026-12-07' });
    expect(data.screens.find((s) => s.screen === 'Watchlist')).toEqual({
      screen: 'Watchlist',
      views: 0,
      lastOpened: null,
    });
    expect(data.screens).toHaveLength(8);
    expect(data.alerts[0]).toMatchObject({ rule: 'drift_band', fired: 2 });
    expect(data.alerts.find((a) => a.rule === 'collection_failing')).toMatchObject({ fired: 0, lastFired: null });
  });
});
