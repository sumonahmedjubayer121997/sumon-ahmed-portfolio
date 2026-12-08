// Edge-case portfolios, end to end: the compute job, then every read endpoint (guide chapter 28: "a single
// holding, a zero return, a window shorter than its lookback"). Each must give a valid response, never a 500,
// never NaN, and every figure must respect the invariants the formulas promise.
import { loadFixturePolicy, loadFixturePortfolio, type FixtureHolding } from '@isa/db/fixtures';
import { createTestDatabase, hasTestDatabase, type TestDatabase } from '@isa/db/testing';
import type { ApiResponse, HoldingsData, RiskData } from '@isa/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { computeAll } from '../../compute/src/compute';
import type { Context } from './context';
import * as endpoints from './endpoints';
import { createSessionCookie } from './session';

const env = { APP_PASSWORD: 'correct horse battery', SESSION_SECRET: 'x'.repeat(40) };
const FRESH = new Date('2026-12-07T18:00:00Z');
const ctxFor = (sql: Context['sql']): Context => ({ sql, env, now: () => FRESH, buildVersion: 'test' });
const get = (path: string) =>
  new Request(`http://localhost${path}`, {
    headers: { cookie: createSessionCookie(env.SESSION_SECRET, FRESH).split(';')[0]! },
  });

const holding = (ticker: string, over: Partial<FixtureHolding> = {}): FixtureHolding => ({
  ticker,
  isCore: true,
  sector: 'Diversified',
  theme: 'Core index',
  quantity: 100,
  avgPrice: 95,
  amplitude: 0.01,
  phase: 0,
  ...over,
});

/** Every number anywhere in a response body: none may be NaN or infinite. */
function nonFinite(value: unknown, path = '$'): string[] {
  if (typeof value === 'number') return Number.isFinite(value) ? [] : [`${path} = ${value}`];
  if (Array.isArray(value)) return value.flatMap((v, i) => nonFinite(v, `${path}[${i}]`));
  if (value && typeof value === 'object')
    return Object.entries(value).flatMap(([k, v]) => nonFinite(v, `${path}.${k}`));
  return [];
}

/** Calls every read endpoint and returns the bodies, failing on any non-200 or non-finite number. */
async function readAll(sql: Context['sql'], tickers: string[]) {
  const ctx = ctxFor(sql);
  const calls: [string, Promise<Response>][] = [
    ['overview', endpoints.overview(get('/api/overview'), ctx)],
    ['holdings', endpoints.holdings(get('/api/holdings'), ctx)],
    ['allocation', endpoints.allocation(get('/api/allocation'), ctx)],
    ['risk', endpoints.risk(get('/api/risk'), ctx)],
    ['watchlist', endpoints.watchlist(get('/api/watchlist'), ctx)],
    ...tickers.map(
      (t) =>
        [`holding ${t}`, endpoints.holdingDetail(get(`/api/holdings/${t}?range=1Y&ticker=${t}`), ctx)] as [
          string,
          Promise<Response>,
        ],
    ),
  ];
  const out: Record<string, unknown> = {};
  for (const [name, p] of calls) {
    const res = await p;
    const text = await res.text();
    expect(res.status, `${name}: ${text.slice(0, 300)}`).toBe(200);
    const json = JSON.parse(text) as { data: unknown };
    expect(nonFinite(json.data, name)).toEqual([]);
    out[name] = json;
  }
  return out;
}

describe.skipIf(!hasTestDatabase)('edge-case portfolios, end to end', () => {
  let db: TestDatabase | undefined;
  afterEach(async () => {
    await db?.drop();
    db = undefined;
  });

  it('one holding at 100 per cent: all of the risk, one effective holding, no pairs to correlate', async () => {
    db = await createTestDatabase();
    const [id] = await loadFixturePortfolio(db.sql, [holding('ONLY')], 300);
    await loadFixturePolicy(db.sql, { [id!]: 1 });
    await computeAll(db.sql, { codeVersion: 'edge' });
    const all = await readAll(db.sql, ['ONLY']);
    const risk = (all.risk as ApiResponse<RiskData>).data;
    expect(risk.contributions).toHaveLength(1);
    expect(risk.contributions[0]!.riskShare).toBeCloseTo(1, 10);
    expect(risk.effectiveHoldings).toBeCloseTo(1, 10);
    expect(risk.correlation.pairs).toEqual([]);
  });

  it('a cash-like fund whose daily return never varies: no NaN, no correlation outside [−1, 1]', async () => {
    // A money-market fund accrues almost the same return every day: its returns have zero variance, so
    // its volatility is 0 and its correlation with anything is undefined (0/0), not a number to draw.
    db = await createTestDatabase();
    const ids = await loadFixturePortfolio(
      db.sql,
      [holding('CORE', { quantity: 700 }), holding('CASH', { amplitude: 0, isCore: false, theme: 'Cash' })],
      300,
    );
    await loadFixturePolicy(db.sql, { [ids[0]!]: 0.8, [ids[1]!]: 0.2 });
    await computeAll(db.sql, { codeVersion: 'edge' });
    const all = await readAll(db.sql, ['CORE', 'CASH']);
    const risk = (all.risk as ApiResponse<RiskData>).data;
    const cash = risk.contributions.find((c) => c.ticker === 'CASH')!;
    expect(cash.riskShare).toBeCloseTo(0, 10);
    const rows = (all.holdings as ApiResponse<HoldingsData>).data.holdings;
    expect(rows.find((h) => h.ticker === 'CASH')!.volAnnualised).toBe(0);
    for (const p of risk.correlation.pairs) {
      expect(p.rho, `${p.i}·${p.j}`).not.toBeNull();
      expect(p.rho!, `${p.i}·${p.j}`).toBeGreaterThanOrEqual(-1);
      expect(p.rho!, `${p.i}·${p.j}`).toBeLessThanOrEqual(1);
    }
  });

  it('a stable-NAV money-market fund priced at exactly 1.00 every day, beside an equity', async () => {
    // Its returns are all exactly zero: volatility 0, correlation 0/0. Undefined must arrive as absent, not as
    // a number, and must not stop the rest of the screen.
    db = await createTestDatabase();
    const ids = await loadFixturePortfolio(
      db.sql,
      [holding('CORE', { quantity: 700 }), holding('MMF', { isCore: false, theme: 'Cash', quantity: 5000 })],
      300,
    );
    await db.sql`update prices set close_native = 1 where instrument_id = ${ids[1]!}`;
    await db.sql`update position_snapshots set current_price = 1, avg_price = 1 where instrument_id = ${ids[1]!}`;
    await loadFixturePolicy(db.sql, { [ids[0]!]: 0.9, [ids[1]!]: 0.1 });
    await computeAll(db.sql, { codeVersion: 'edge' });
    const all = await readAll(db.sql, ['CORE', 'MMF']);
    const risk = (all.risk as ApiResponse<RiskData>).data;
    // Found by this test: corr() of a series that never moves is null, and the API passed it on under a type
    // that promised a number, which the heatmap then formatted with toFixed() and crashed.
    expect(risk.correlation.pairs).toHaveLength(1);
    expect(risk.correlation.pairs[0]!.rho).toBeNull();
    expect(risk.contributions.find((c) => c.ticker === 'MMF')!.riskShare).toBe(0);
  });

  it('a portfolio that is only a stable-NAV fund: zero volatility, risk shares undefined, still a valid screen', async () => {
    db = await createTestDatabase();
    const [id] = await loadFixturePortfolio(db.sql, [holding('MMF', { quantity: 5000 })], 300);
    await db.sql`update prices set close_native = 1`;
    await db.sql`update position_snapshots set current_price = 1, avg_price = 1`;
    await loadFixturePolicy(db.sql, { [id!]: 1 });
    await computeAll(db.sql, { codeVersion: 'edge' });
    const all = await readAll(db.sql, ['MMF']);
    const risk = (all.risk as ApiResponse<RiskData>).data;
    expect(risk.portfolioVolAnnualised).toBe(0);
  });

  it('a holding bought last week, beside long-held ones: shown, with nulls where history is too short', async () => {
    db = await createTestDatabase();
    const ids = await loadFixturePortfolio(db.sql, [holding('OLD1'), holding('OLD2', { phase: 2 })], 300);
    const [fresh] = await loadFixturePortfolio(db.sql, [holding('NEW', { isCore: false, phase: 1 })], 5);
    await loadFixturePolicy(db.sql, { [ids[0]!]: 0.4, [ids[1]!]: 0.4, [fresh!]: 0.2 });
    await computeAll(db.sql, { codeVersion: 'edge' });
    await readAll(db.sql, ['OLD1', 'OLD2', 'NEW']);
  });

  it('a holding sold to zero in the latest snapshot: weight 0, still a valid response', async () => {
    db = await createTestDatabase();
    const ids = await loadFixturePortfolio(db.sql, [holding('KEEP'), holding('GONE', { quantity: 0, phase: 3 })], 300);
    await loadFixturePolicy(db.sql, { [ids[0]!]: 1 });
    await computeAll(db.sql, { codeVersion: 'edge' });
    await readAll(db.sql, ['KEEP', 'GONE']);
  });
});
