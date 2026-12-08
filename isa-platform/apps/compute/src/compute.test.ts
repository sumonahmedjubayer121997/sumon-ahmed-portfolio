import {
  FIXTURE_AS_OF as AS_OF,
  FIXTURE_PORTFOLIO as portfolio,
  loadFixturePolicy as policy,
  loadFixturePortfolio as load,
} from '@isa/db/fixtures';
import { createTestDatabase, hasTestDatabase, type TestDatabase } from '@isa/db/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeAll } from './compute';

describe.skipIf(!hasTestDatabase)('computeAll (real Postgres)', () => {
  let db: TestDatabase;
  beforeEach(async () => {
    db = await createTestDatabase();
  });
  afterEach(async () => {
    await db?.drop();
  });

  it('returns no-data on an empty database, writing nothing', async () => {
    const summary = await computeAll(db.sql, { codeVersion: 'test' });
    expect(summary.status).toBe('no-data');
    const [m] = await db.sql<{ n: number }[]>`select count(*)::int as n from metrics_daily`;
    expect(m!.n).toBe(0);
  });

  it('computes weights, volatility and risk shares that honour their invariants', async () => {
    await load(db.sql, portfolio, 600);
    const summary = await computeAll(db.sql, { codeVersion: 'abc123' });
    expect(summary).toMatchObject({ status: 'computed', asOfDate: AS_OF, holdings: 3 });

    const rows = await db.sql<
      {
        ticker: string | null;
        weight: number;
        risk_share: number;
        vol: number | null;
        observations: number;
        code_version: string;
      }[]
    >`
      select i.ticker, m.weight::float8 as weight, m.risk_share::float8 as risk_share,
             m.vol_annualised::float8 as vol, m.observations, m.code_version
      from metrics_daily m left join instruments i on i.id = m.instrument_id
      order by i.ticker nulls last`;
    const holdings = rows.filter((r) => r.ticker !== null);
    expect(holdings.reduce((s, r) => s + r.weight, 0)).toBeCloseTo(1, 5);
    expect(holdings.reduce((s, r) => s + r.risk_share, 0)).toBeCloseTo(1, 5);
    expect(rows.every((r) => r.code_version === 'abc123')).toBe(true);
    // The volatile satellite drives more risk than its weight.
    const wild = holdings.find((r) => r.ticker === 'WILD')!;
    expect(wild.risk_share).toBeGreaterThan(wild.weight);
    const total = rows.find((r) => r.ticker === null)!;
    expect(total.vol).not.toBeNull();
    expect(total.observations).toBe(252);

    const [es] = await db.sql<
      { es: number }[]
    >`select expected_shortfall_gbp::float8 as es from metrics_daily where instrument_id is null`;
    expect(es!.es).toBeGreaterThan(0);
    const [idx] = await db.sql<
      { n: number; max_dd: number }[]
    >`select count(*)::int as n, max(drawdown)::float8 as max_dd from portfolio_index_daily`;
    expect(idx!.n).toBe(600);
    expect(idx!.max_dd).toBeLessThanOrEqual(0);
  });

  it('stores null rather than noise when history is too short', async () => {
    await load(db.sql, portfolio, 60);
    await computeAll(db.sql, { codeVersion: 'test' });
    const rows = await db.sql<{ vol: string | null; risk_share: string | null; es: string | null }[]>`
      select vol_annualised as vol, risk_share, expected_shortfall_gbp as es from metrics_daily`;
    expect(rows.every((r) => r.vol === null && r.risk_share === null && r.es === null)).toBe(true);
  });

  it('records breaches against the policy in force and notifies once, not on every run', async () => {
    const [core, calm, wild] = await load(db.sql, portfolio, 300);
    await policy(db.sql, { [core!]: 0.7, [calm!]: 0.15, [wild!]: 0.15 });

    const first = await computeAll(db.sql, { codeVersion: 'test' });
    expect(first.breaches).toBeGreaterThan(0);
    expect(first.newAlerts).toBe(first.breaches);
    const rules = (
      await db.sql<{ rule: string; subject: string }[]>`select rule, subject from breaches_daily order by rule, subject`
    ).map((r) => `${r.rule}:${r.subject}`);
    // The core fund is over 75% of the portfolio, yet never position-capped: it is governed by its target.
    expect(rules.some((r) => r.endsWith(':CORE') && r.startsWith('position_cap'))).toBe(false);

    const again = await computeAll(db.sql, { codeVersion: 'test' });
    expect(again.breaches).toBe(first.breaches);
    expect(again.newAlerts).toBe(0);
    const [alerts] = await db.sql<{ n: number }[]>`select count(*)::int as n from alerts`;
    expect(alerts!.n).toBe(first.breaches);
  });

  it('is idempotent: a rerun replaces its own rows', async () => {
    await load(db.sql, portfolio, 300);
    const count = async () => (await db.sql<{ n: number }[]>`select count(*)::int as n from metrics_daily`)[0]!.n;
    await computeAll(db.sql, { codeVersion: 'v1' });
    const once = await count();
    await computeAll(db.sql, { codeVersion: 'v2' });
    expect(await count()).toBe(once);
    const versions = await db.sql<{ code_version: string }[]>`select distinct code_version from metrics_daily`;
    expect(versions.map((v) => v.code_version)).toEqual(['v2']);
  });
});
