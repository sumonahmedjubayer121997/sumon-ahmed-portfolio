import { createSql } from '@isa/db';
import { FIXTURE_PORTFOLIO, loadFixturePolicy, loadFixturePortfolio } from '@isa/db/fixtures';
import { createTestDatabase, hasTestDatabase, type TestDatabase } from '@isa/db/testing';
import type {
  ApiError,
  ApiResponse,
  HoldingDetailData,
  HoldingsData,
  JournalData,
  OverviewData,
  RiskData,
  AllocationData,
} from '@isa/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeAll } from '../../compute/src/compute';
import type { Context } from './context';
import * as endpoints from './endpoints';
import { createSessionCookie } from './session';

const env = { APP_PASSWORD: 'correct horse battery', SESSION_SECRET: 'x'.repeat(40) };
// Shortly after the fixture snapshot (16:37 UTC on 2026-12-07): fresh data.
const FRESH = new Date('2026-12-07T18:00:00Z');

function ctxFor(sql: Context['sql'], now = FRESH): Context {
  return { sql, env, now: () => now, buildVersion: 'test-build' };
}

function get(path: string, now = FRESH, signedIn = true): Request {
  const headers: Record<string, string> = {};
  if (signedIn) headers.cookie = createSessionCookie(env.SESSION_SECRET, now).split(';')[0]!;
  return new Request(`http://localhost${path}`, { headers });
}

async function body<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe('API without a database', () => {
  const offline = createSql('postgres://postgres:postgres@127.0.0.1:1/none', { max: 1 });
  afterAll(() => offline.end());

  it('refuses requests without a session, before touching the database', async () => {
    const res = await endpoints.overview(get('/api/overview', FRESH, false), ctxFor(offline));
    expect(res.status).toBe(401);
    expect((await body<ApiError>(res)).error.code).toBe('UNAUTHORISED');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('reports an unreachable database as UPSTREAM_DOWN, not as empty data', async () => {
    const res = await endpoints.overview(get('/api/overview'), ctxFor(offline));
    expect(res.status).toBe(503);
    expect((await body<ApiError>(res)).error.code).toBe('UPSTREAM_DOWN');
  });

  it('accepts GET only on screen endpoints', async () => {
    const res = await endpoints.overview(
      new Request('http://localhost/api/overview', { method: 'POST' }),
      ctxFor(offline),
    );
    expect(res.status).toBe(405);
  });

  it('signs in with the password and sets the cookie; refuses a wrong one', async () => {
    const post = (password: string) =>
      endpoints.session(
        new Request('http://localhost/api/session', { method: 'POST', body: JSON.stringify({ password }) }),
        ctxFor(offline),
      );
    const wrong = await post('guess');
    expect(wrong.status).toBe(401);
    const right = await post(env.APP_PASSWORD);
    expect(right.status).toBe(204);
    expect(right.headers.get('set-cookie')).toMatch(/isa_session=v1\..*HttpOnly; Secure; SameSite=Strict/);
  });
});

describe.skipIf(!hasTestDatabase)('API (real Postgres)', () => {
  describe('with an empty database', () => {
    let db: TestDatabase;
    beforeAll(async () => {
      db = await createTestDatabase();
    });
    afterAll(() => db?.drop());

    it('/api/overview returns a valid response with empty data and NO_DATA, not a 500 (the step 19 check)', async () => {
      const res = await endpoints.overview(get('/api/overview'), ctxFor(db.sql));
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toBe('private, max-age=60, stale-while-revalidate=300');
      const { data, meta } = await body<ApiResponse<OverviewData>>(res);
      expect(data).toEqual({
        verdict: { inPolicy: null, breachCount: 0, policyVersionId: null, policyEffectiveFrom: null },
        breaches: [],
        value: null,
        holdings: [],
        upcoming: [],
      });
      expect(meta).toEqual({
        asOf: null,
        computedAt: null,
        codeVersion: 'test-build',
        stale: false,
        notice: { code: 'NO_DATA', message: expect.any(String) },
      });
    });

    it.each([
      ['holdings', endpoints.holdings],
      ['risk', endpoints.risk],
      ['allocation', endpoints.allocation],
      ['journal', endpoints.journal],
    ])('/api/%s is a 200 with NO_DATA too', async (name, endpoint) => {
      const res = await endpoint(get(`/api/${name}`), ctxFor(db.sql));
      expect(res.status).toBe(200);
      expect((await body<ApiResponse<unknown>>(res)).meta.notice?.code).toBe('NO_DATA');
    });

    it('an unknown ticker is NOT_FOUND', async () => {
      const res = await endpoints.holdingDetail(get('/api/holdings/NOPE'), ctxFor(db.sql));
      expect(res.status).toBe(404);
      expect((await body<ApiError>(res)).error.code).toBe('NOT_FOUND');
    });
  });

  describe('with collected and computed data', () => {
    let db: TestDatabase;
    let ids: number[];
    beforeAll(async () => {
      db = await createTestDatabase();
      ids = await loadFixturePortfolio(db.sql, FIXTURE_PORTFOLIO, 300);
      await loadFixturePolicy(db.sql, { [ids[0]!]: 0.7, [ids[1]!]: 0.15, [ids[2]!]: 0.15 });
      await db.sql`insert into cash_snapshots (captured_at, free, source) values ('2026-12-07T16:37:00Z', 1250.5, 'fixture')`;
      await db.sql`
        insert into journal (entry_date, action, instrument_id, thesis, must_be_true, would_prove_wrong, emotional_state, review_6m)
        values ('2026-12-06', 'sell', ${ids[2]!}, 'Fixture thesis.', 'x', 'y', 5, '2026-12-10')`;
      await computeAll(db.sql, { codeVersion: 'computed-v1' });
    });
    afterAll(() => db?.drop());

    it('overview: verdict first, breaches as sentences, value second', async () => {
      const { data, meta } = await body<ApiResponse<OverviewData>>(
        await endpoints.overview(get('/api/overview'), ctxFor(db.sql)),
      );
      const stored = await db.sql<{ message: string }[]>`select message from breaches_daily order by rule, subject`;
      expect(data.verdict.breachCount).toBe(stored.length);
      expect(data.verdict.inPolicy).toBe(stored.length === 0);
      expect(data.breaches.map((b) => b.message)).toEqual(stored.map((s) => s.message));
      expect(data.holdings).toHaveLength(3);
      expect(data.holdings.every((h) => h.sparkline.length === 30)).toBe(true);
      expect(data.holdings.reduce((s, h) => s + h.weight, 0)).toBeCloseTo(1, 5);
      expect(data.value?.totalGbp).toBeCloseTo(
        data.holdings.reduce((s, h) => s + h.valueGbp, 0),
        6,
      );
      expect(data.value?.cashGbp).toBe(1250.5);
      expect(data.upcoming).toEqual([
        { date: '2026-12-10', kind: 'journal_review', label: '6-month review of WILD', instrumentId: ids[2] },
      ]);
      expect(meta).toMatchObject({
        asOf: '2026-12-07T16:37:00.000Z',
        codeVersion: 'computed-v1',
        stale: false,
        notice: null,
      });
      expect(meta.computedAt).not.toBeNull();
    });

    it('marks data stale, on the server, once a scheduled run is overdue', async () => {
      const later = new Date('2026-12-09T12:00:00Z');
      const { meta } = await body<ApiResponse<OverviewData>>(
        await endpoints.overview(get('/api/overview', later), ctxFor(db.sql, later)),
      );
      expect(meta.stale).toBe(true);
      expect(meta.notice?.code).toBe('STALE_DATA');
    });

    it('holdings: totals add up and every row traces to stored figures', async () => {
      const { data } = await body<ApiResponse<HoldingsData>>(
        await endpoints.holdings(get('/api/holdings'), ctxFor(db.sql)),
      );
      expect(data.holdings).toHaveLength(3);
      expect(data.totals.valueGbp).toBeCloseTo(
        data.holdings.reduce((s, h) => s + h.valueGbp, 0),
        6,
      );
      const core = data.holdings.find((h) => h.ticker === 'CORE')!;
      expect(core.costGbp).toBeCloseTo(700 * 90, 6);
      expect(core.target).toBeCloseTo(0.7, 6);
    });

    it('holding detail: price range with moving averages, and validation of the range', async () => {
      const res = await endpoints.holdingDetail(get('/api/holdings/CORE?range=3M'), ctxFor(db.sql));
      const { data } = await body<ApiResponse<HoldingDetailData>>(res);
      expect(data.instrument.ticker).toBe('CORE');
      expect(data.position?.quantity).toBe(700);
      expect(data.prices.length).toBeGreaterThan(55);
      expect(data.prices.length).toBeLessThan(70);
      expect(data.prices.at(-1)!.sma200).not.toBeNull();
      expect(data.positionHistory).toEqual([{ date: '2026-12-07', quantity: 700 }]);

      const bad = await endpoints.holdingDetail(get('/api/holdings/CORE?range=2W'), ctxFor(db.sql));
      expect(bad.status).toBe(400);
    });

    it('risk: contributions sum to one and expected shortfall is in pounds', async () => {
      const { data } = await body<ApiResponse<RiskData>>(await endpoints.risk(get('/api/risk'), ctxFor(db.sql)));
      expect(data.contributions.reduce((s, c) => s + (c.riskShare ?? 0), 0)).toBeCloseTo(1, 5);
      expect(data.expectedShortfall.gbp).toBeGreaterThan(0);
      expect(data.drawdown.series).toHaveLength(300);
      for (const p of data.correlation.pairs) expect(Math.abs(p.rho)).toBeLessThanOrEqual(1);
    });

    it('allocation: drift by instrument and by theme', async () => {
      const { data } = await body<ApiResponse<AllocationData>>(
        await endpoints.allocation(get('/api/allocation'), ctxFor(db.sql)),
      );
      expect(data.policy?.rebalanceBand).toBe(0.05);
      expect(data.byInstrument).toHaveLength(3);
      expect(data.byTheme.map((t) => t.theme).sort()).toEqual(['Core index', 'Growth', 'Income']);
    });

    it('journal: the seven-day rule and reviews due', async () => {
      const { data } = await body<ApiResponse<JournalData>>(
        await endpoints.journal(get('/api/journal'), ctxFor(db.sql)),
      );
      expect(data.entries[0]?.coolingUntil).toBe('2026-12-13');
      expect(data.reviewsDue).toEqual([
        { entryId: data.entries[0]!.id, ticker: 'WILD', due: '2026-12-10', which: '6m' },
      ]);
    });
  });
});
