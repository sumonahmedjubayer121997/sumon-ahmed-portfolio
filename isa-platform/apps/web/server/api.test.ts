import { createSql } from '@isa/db';
import { EnvError } from '@isa/domain';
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
  WatchlistData,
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

  it('turns a missing or invalid .env into a readable error that names each variable, never its value', async () => {
    const broken = () => {
      throw new EnvError(
        'Invalid environment:\n  APP_PASSWORD: must be at least 12 characters\n  SESSION_SECRET: is missing',
      );
    };
    const res = await endpoints.session(
      new Request('http://localhost/api/session', { method: 'POST', body: JSON.stringify({ password: 'short' }) }),
      broken,
    );
    expect(res.status).toBe(500);
    const { error } = await body<ApiError>(res);
    expect(error.message).toBe(
      'The server is not set up: APP_PASSWORD: must be at least 12 characters; SESSION_SECRET: is missing. Fix isa-platform/.env and restart it (npm run doctor checks it).',
    );
    expect(error.message).not.toContain('short');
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
  describe('sign-in throttling', () => {
    let db: TestDatabase;
    beforeAll(async () => {
      db = await createTestDatabase();
    });
    afterAll(() => db?.drop());
    const post = (password: string, ip: string) =>
      endpoints.session(
        new Request('http://localhost/api/session', {
          method: 'POST',
          headers: { 'x-real-ip': ip },
          body: JSON.stringify({ password }),
        }),
        ctxFor(db.sql),
      );

    it('after ten wrong passwords from one client, refuses even the right one for fifteen minutes', async () => {
      const wrong = await Promise.all(Array.from({ length: 10 }, () => post('guess-guess-guess', '203.0.113.7')));
      expect(wrong.every((r) => r.status === 401)).toBe(true);
      const locked = await post(env.APP_PASSWORD, '203.0.113.7');
      expect(locked.status).toBe(429);
      expect((await body<ApiError>(locked)).error.code).toBe('RATE_LIMITED');
      // Another client is unaffected, and nothing about the address is stored in the clear.
      expect((await post(env.APP_PASSWORD, '198.51.100.2')).status).toBe(204);
      const stored = await db.sql<{ client: string }[]>`select distinct client from sign_in_attempts`;
      expect(stored.map((r) => r.client).join()).not.toContain('203.0.113.7');
      // Fifteen minutes later the client may try again.
      const later = await endpoints.session(
        new Request('http://localhost/api/session', {
          method: 'POST',
          headers: { 'x-real-ip': '203.0.113.7' },
          body: JSON.stringify({ password: env.APP_PASSWORD }),
        }),
        ctxFor(db.sql, new Date(FRESH.getTime() + 16 * 60_000)),
      );
      expect(later.status).toBe(204);
    });
  });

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
        failingRuns: 0,
        sample: false,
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
      expect(data.prices).toHaveLength(63); // three months is 63 trading days, not 92 calendar days
      expect(data.prices.at(-1)!.sma200).not.toBeNull();
      expect(data.positionHistory).toEqual([{ date: '2026-12-07', quantity: 700 }]);

      const bad = await endpoints.holdingDetail(get('/api/holdings/CORE?range=2W'), ctxFor(db.sql));
      expect(bad.status).toBe(400);
    });

    it('ALL starts when the holding was first held, not at the start of the price history', async () => {
      const res = await endpoints.holdingDetail(get('/api/holdings/CORE?range=ALL'), ctxFor(db.sql));
      const { data } = await body<ApiResponse<HoldingDetailData>>(res);
      expect(data.heldSince).toBe('2026-12-07');
      expect(data.prices.every((p) => p.date >= '2026-12-07')).toBe(true);
    });

    it('risk: contributions sum to one and expected shortfall is in pounds', async () => {
      const { data } = await body<ApiResponse<RiskData>>(await endpoints.risk(get('/api/risk'), ctxFor(db.sql)));
      expect(data.contributions.reduce((s, c) => s + (c.riskShare ?? 0), 0)).toBeCloseTo(1, 5);
      expect(data.expectedShortfall.gbp).toBeGreaterThan(0);
      expect(data.drawdown.series).toHaveLength(300);
      for (const p of data.correlation.pairs) expect(Math.abs(p.rho!)).toBeLessThanOrEqual(1);
    });

    it('allocation: drift by instrument and by theme', async () => {
      const { data } = await body<ApiResponse<AllocationData>>(
        await endpoints.allocation(get('/api/allocation'), ctxFor(db.sql)),
      );
      expect(data.policy?.limits.rebalanceBand).toBe(0.05);
      expect(data.policy?.targets).toHaveLength(3);
      expect(data.pending).toEqual([]);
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

  describe('writes', () => {
    let db: TestDatabase;
    beforeAll(async () => {
      db = await createTestDatabase();
      await loadFixturePortfolio(db.sql, FIXTURE_PORTFOLIO, 300);
      await computeAll(db.sql, { codeVersion: 'computed-v1' });
    });
    afterAll(() => db?.drop());

    const send = (method: string, path: string, payload: unknown, now = FRESH, signedIn = true) => {
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (signedIn) headers.cookie = createSessionCookie(env.SESSION_SECRET, now).split(';')[0]!;
      const url = new URL(`http://localhost${path}`);
      const m = /^\/api\/(?:journal\/(\d+)|watchlist\/([^/]+))/.exec(url.pathname);
      if (m?.[1]) url.searchParams.set('id', m[1]);
      if (m?.[2]) url.searchParams.set('ticker', m[2]);
      return new Request(url, { method, headers, body: JSON.stringify(payload) });
    };

    it('refuses writes without a session', async () => {
      const res = await endpoints.policy(send('POST', '/api/policy', {}, FRESH, false), ctxFor(db.sql));
      expect(res.status).toBe(401);
    });

    it('refuses a body that is not JSON', async () => {
      const req = new Request('http://localhost/api/journal', {
        method: 'POST',
        headers: {
          cookie: createSessionCookie(env.SESSION_SECRET, FRESH).split(';')[0]!,
          'content-type': 'text/plain',
        },
        body: 'thesis=hi',
      });
      expect((await endpoints.journal(req, ctxFor(db.sql))).status).toBe(400);
    });

    it('watchlist: add, see how near the price is, and remove', async () => {
      const empty = await body<ApiResponse<WatchlistData>>(
        await endpoints.watchlist(get('/api/watchlist'), ctxFor(db.sql)),
      );
      expect(empty.meta.notice?.code).toBe('NO_DATA');
      expect(empty.data.candidates.map((c) => c.ticker)).toEqual(['CALM', 'CORE', 'WILD']);

      const bad = await endpoints.watchlistItem(
        send('PUT', '/api/watchlist/WILD', { intrinsicValue: 120, mosTarget: 0.95 }),
        ctxFor(db.sql),
      );
      expect(bad.status).toBe(400);

      const ok = await endpoints.watchlistItem(
        send('PUT', '/api/watchlist/WILD', { intrinsicValue: 1000, mosTarget: 0.25, thesis: 'x' }),
        ctxFor(db.sql),
      );
      expect(ok.status).toBe(200);
      const after = await body<ApiResponse<WatchlistData>>(
        await endpoints.watchlist(get('/api/watchlist'), ctxFor(db.sql)),
      );
      const wild = after.data.items[0]!;
      expect(wild.maxBuyPrice).toBe(750);
      expect(wild.near).toBe(true); // the price is far below the maximum buy price
      expect(wild.distance).toBeLessThan(0);
      expect(wild.lastReviewed).toBe('2026-12-07');

      expect((await endpoints.watchlistItem(send('DELETE', '/api/watchlist/WILD', {}), ctxFor(db.sql))).status).toBe(
        200,
      );
      expect((await endpoints.watchlistItem(send('DELETE', '/api/watchlist/WILD', {}), ctxFor(db.sql))).status).toBe(
        404,
      );
    });

    it('journal: a sale at emotional state 5 waits seven days, then is reconsidered once', async () => {
      const entry = {
        entryDate: '2026-12-07',
        action: 'sell',
        ticker: 'WILD',
        thesis: 'Sold after a fall.',
        mustBeTrue: 'a',
        wouldProveWrong: 'b',
        emotionalState: 5,
      };
      const res = await endpoints.journal(send('POST', '/api/journal', entry), ctxFor(db.sql));
      expect(res.status).toBe(201);
      const { data } = await body<{ data: { id: number; coolingUntil: string } }>(res);
      expect(data.coolingUntil).toBe('2026-12-14');

      const answers = { thesis: 'Still sell.', mustBeTrue: 'a2', wouldProveWrong: 'b2', decision: 'proceed' };
      const early = await endpoints.journalReconsider(
        send('POST', `/api/journal/${data.id}/reconsider`, answers),
        ctxFor(db.sql),
      );
      expect(early.status).toBe(400);
      expect((await body<ApiError>(early)).error.message).toContain('2026-12-14');

      const later = new Date('2026-12-15T10:00:00Z');
      const due = await body<ApiResponse<JournalData>>(
        await endpoints.journal(get('/api/journal', later), ctxFor(db.sql, later)),
      );
      expect(due.data.reconsiderDue).toEqual([{ entryId: data.id, ticker: 'WILD', since: '2026-12-14' }]);

      const ok = await endpoints.journalReconsider(
        send('POST', `/api/journal/${data.id}/reconsider`, answers, later),
        ctxFor(db.sql, later),
      );
      expect(ok.status).toBe(200);
      const again = await endpoints.journalReconsider(
        send('POST', `/api/journal/${data.id}/reconsider`, answers, later),
        ctxFor(db.sql, later),
      );
      expect(again.status).toBe(400);

      const after = await body<ApiResponse<JournalData>>(
        await endpoints.journal(get('/api/journal', later), ctxFor(db.sql, later)),
      );
      const stored = after.data.entries.find((e) => e.id === data.id)!;
      expect(stored.thesis).toBe('Sold after a fall.'); // the original answers are kept
      expect(stored.reconsideration).toEqual(answers);
      expect(after.data.reconsiderDue).toEqual([]);
    });

    it('journal: recording the 6-month review leaves the 12-month one due', async () => {
      const entry = {
        entryDate: '2026-06-01',
        action: 'buy',
        ticker: 'CALM',
        thesis: 'Bought.',
        mustBeTrue: 'a',
        wouldProveWrong: 'b',
        emotionalState: 2,
      };
      const { data } = await body<{ data: { id: number } }>(
        await endpoints.journal(send('POST', '/api/journal', entry), ctxFor(db.sql)),
      );
      const at = new Date('2027-06-05T10:00:00Z');
      const before = await body<ApiResponse<JournalData>>(
        await endpoints.journal(get('/api/journal', at), ctxFor(db.sql, at)),
      );
      expect(before.data.reviewsDue.filter((r) => r.entryId === data.id).map((r) => r.which)).toEqual(['6m', '12m']);
      const review = { which: '6m', outcome: 'On track.', thesisOrLuck: 'thesis' };
      expect(
        (await endpoints.journalReview(send('POST', `/api/journal/${data.id}/review`, review, at), ctxFor(db.sql, at)))
          .status,
      ).toBe(200);
      const after = await body<ApiResponse<JournalData>>(
        await endpoints.journal(get('/api/journal', at), ctxFor(db.sql, at)),
      );
      expect(after.data.reviewsDue.filter((r) => r.entryId === data.id).map((r) => r.which)).toEqual(['12m']);
      expect(after.data.entries.find((e) => e.id === data.id)!.outcome).toContain('6-month review');
    });

    it('journal: rejects a future date and a buy without an instrument', async () => {
      const base = { action: 'buy', thesis: 't', mustBeTrue: 'a', wouldProveWrong: 'b', emotionalState: 3 };
      expect(
        (
          await endpoints.journal(
            send('POST', '/api/journal', { ...base, entryDate: '2027-01-01', ticker: 'CALM' }),
            ctxFor(db.sql),
          )
        ).status,
      ).toBe(400);
      expect(
        (await endpoints.journal(send('POST', '/api/journal', { ...base, entryDate: '2026-12-01' }), ctxFor(db.sql)))
          .status,
      ).toBe(400);
    });

    it('policy: a change cannot take effect inside fourteen days, and shows as pending until it does', async () => {
      const policy = {
        effectiveFrom: '2026-12-10',
        maxPositionAtCost: 0.1,
        maxPositionAfterGrowth: 0.15,
        maxSector: 0.35,
        maxSatellitesTotal: 0.4,
        maxSatelliteCount: 5,
        minPositionGbp: 500,
        rebalanceBand: 0.05,
        targets: [
          { ticker: 'CORE', target: 0.7 },
          { ticker: 'CALM', target: 0.15 },
          { ticker: 'WILD', target: 0.15 },
        ],
      };
      const soon = await endpoints.policy(send('POST', '/api/policy', policy), ctxFor(db.sql));
      expect(soon.status).toBe(400);
      expect((await body<ApiError>(soon)).error.message).toContain('2026-12-21');

      const badTargets = await endpoints.policy(
        send('POST', '/api/policy', {
          ...policy,
          effectiveFrom: '2026-12-21',
          targets: [{ ticker: 'CORE', target: 0.5 }],
        }),
        ctxFor(db.sql),
      );
      expect(badTargets.status).toBe(400);

      const ok = await endpoints.policy(
        send('POST', '/api/policy', { ...policy, effectiveFrom: '2026-12-21' }),
        ctxFor(db.sql),
      );
      expect(ok.status).toBe(201);
      const alloc = await body<ApiResponse<AllocationData>>(
        await endpoints.allocation(get('/api/allocation'), ctxFor(db.sql)),
      );
      expect(alloc.data.policy).toBeNull();
      expect(alloc.data.pending.map((v) => v.effectiveFrom)).toEqual(['2026-12-21']);
    });
  });
});
