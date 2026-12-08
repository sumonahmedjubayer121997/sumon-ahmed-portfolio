import { FIXTURE_PORTFOLIO, loadFixturePolicy, loadFixturePortfolio } from '@isa/db/fixtures';
import { createTestDatabase, hasTestDatabase, type TestDatabase } from '@isa/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeAll } from './compute';
import { formatReport, runIntegrityChecks, type CheckResult } from './integrity';

const NOW = new Date('2026-12-07T18:00:00Z');
const status = (results: CheckResult[], check: string) => results.find((r) => r.check === check)?.status;

describe.skipIf(!hasTestDatabase)('integrity checks (real Postgres)', () => {
  let db: TestDatabase;
  let ids: number[];
  beforeAll(async () => {
    db = await createTestDatabase();
    ids = await loadFixturePortfolio(db.sql, FIXTURE_PORTFOLIO, 300);
    await loadFixturePolicy(db.sql, { [ids[0]!]: 0.7, [ids[1]!]: 0.15, [ids[2]!]: 0.15 });
    await computeAll(db.sql, { codeVersion: 'integrity' });
  });
  afterAll(() => db?.drop());

  it('passes every check on clean, computed data', async () => {
    const results = await runIntegrityChecks(db.sql, NOW);
    expect(
      results.filter((r) => r.status !== 'ok'),
      formatReport(results),
    ).toEqual([]);
  });

  it('finds a broker total that disagrees, a split, a gap, a crashed run and sample rows beside real ones', async () => {
    const [snap] = await db.sql<{ total: number }[]>`
      select sum(value_gbp)::float8 as total from position_snapshots`;
    await db.sql`insert into cash_snapshots (captured_at, free, total, source)
                 values ('2026-12-07T16:37:00Z', 100, ${snap!.total * 1.1 + 100}, 'fixture')`;
    await db.sql`update prices set close_native = close_native * 3
                 where instrument_id = ${ids[1]!} and trade_date >= '2026-11-20'`;
    await db.sql`delete from prices where instrument_id = ${ids[2]!} and trade_date between '2026-11-10' and '2026-11-13'`;
    await db.sql`insert into ingest_runs (kind, status, started_at) values ('collect', 'running', '2026-12-07T10:37:00Z')`;
    await db.sql`insert into prices (instrument_id, trade_date, close_native, currency, fx_rate_to_gbp, source)
                 values (${ids[0]!}, '2016-01-04', 50, 'GBP', 1, 'sample')`;
    const results = await runIntegrityChecks(db.sql, NOW);
    expect(status(results, 'reconciles-with-broker')).toBe('warn');
    expect(status(results, 'no-implausible-jumps')).toBe('warn');
    expect(status(results, 'no-price-gaps')).toBe('warn');
    expect(status(results, 'no-stuck-runs')).toBe('warn');
    expect(status(results, 'no-sample-beside-real')).toBe('fail');
    expect(formatReport(results).split('\n')[0]).toMatch(/^✗ no-sample-beside-real/);
    expect(results.find((r) => r.check === 'no-price-gaps')!.detail).toMatch(/WILD 4 weekdays from 2026-11-10/);
  });
});
