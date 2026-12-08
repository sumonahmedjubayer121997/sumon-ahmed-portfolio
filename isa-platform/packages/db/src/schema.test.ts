import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadMigrations, migrateDown, migrateUp } from './migrations';
import { createTestDatabase, hasTestDatabase, type TestDatabase } from './testing';

describe.skipIf(!hasTestDatabase)('schema (real Postgres)', () => {
  let db: TestDatabase;
  beforeAll(async () => {
    db = await createTestDatabase();
  });
  afterAll(async () => {
    await db?.drop();
  });

  async function instrument(ticker = 'AAPL', currency = 'USD'): Promise<number> {
    const [row] = await db.sql<{ id: string }[]>`
      insert into instruments (ticker, broker_ticker, name, currency)
      values (${ticker}, ${ticker + '_EQ'}, ${ticker + ' Inc'}, ${currency})
      returning id`;
    return Number(row!.id);
  }

  describe('migrations', () => {
    it('re-running is a no-op', async () => {
      expect(await migrateUp(db.sql)).toEqual([]);
    });

    it('refuses to run when an applied migration was edited', async () => {
      const edited = loadMigrations().map((m) => ({ ...m, checksum: 'edited' }));
      await expect(migrateUp(db.sql, edited)).rejects.toThrow(/was edited after it was applied/);
    });

    it('rolls back and re-applies cleanly', async () => {
      const scratch = await createTestDatabase();
      try {
        expect(await migrateDown(scratch.sql)).toBe('0003_hardening');
        expect(await migrateDown(scratch.sql)).toBe('0002_journal_reconsideration');
        expect(await migrateDown(scratch.sql)).toBe('0001_initial');
        const [t] = await scratch.sql`select to_regclass('public.prices') as t`;
        expect(t!.t).toBeNull();
        expect(await migrateUp(scratch.sql)).toEqual([
          '0001_initial',
          '0002_journal_reconsideration',
          '0003_hardening',
        ]);
      } finally {
        await scratch.drop();
      }
    });
  });

  describe('idempotency (the step 13 check)', () => {
    it('the same price row inserted twice is rejected, never duplicated', async () => {
      const id = await instrument('IDEM');
      const insert = () => db.sql`
        insert into prices (instrument_id, trade_date, close_native, currency, fx_rate_to_gbp, source)
        values (${id}, '2026-12-07', 293.10, 'USD', 0.79, 'test')`;
      await insert();
      await expect(insert()).rejects.toThrow(/duplicate key/);
      await db.sql`
        insert into prices (instrument_id, trade_date, close_native, currency, fx_rate_to_gbp, source)
        values (${id}, '2026-12-07', 293.10, 'USD', 0.79, 'test')
        on conflict (instrument_id, trade_date) do nothing`;
      const [c] = await db.sql<{ n: number }[]>`select count(*)::int as n from prices where instrument_id = ${id}`;
      expect(c!.n).toBe(1);
    });

    it('a snapshot of the same instrument at the same instant is rejected', async () => {
      const id = await instrument('SNAP');
      const insert = () => db.sql`
        insert into position_snapshots (captured_at, instrument_id, quantity, avg_price, current_price, currency, fx_rate_to_gbp)
        values ('2026-12-08T10:37:00Z', ${id}, 3, 250, 293.1, 'USD', 0.79)`;
      await insert();
      await expect(insert()).rejects.toThrow(/duplicate key/);
    });
  });

  describe('money and units', () => {
    it('converts pence to pounds through the stored rate', async () => {
      const id = await instrument('VUSA', 'GBX');
      await db.sql`
        insert into prices (instrument_id, trade_date, close_native, currency, fx_rate_to_gbp, source)
        values (${id}, '2026-12-07', 9512.5, 'GBX', 0.01, 'test')`;
      const [p] = await db.sql<{ close_gbp: string }[]>`select close_gbp from prices where instrument_id = ${id}`;
      expect(p!.close_gbp).toBe('95.125000');
    });

    // Postgres orders NaN above every number, so `close_native > 0` alone accepted it (found in step 45).
    it('rejects NaN in any numeric column, which a positive check alone lets through', async () => {
      const id = await instrument('NANP', 'GBP');
      await expect(
        db.sql`insert into prices (instrument_id, trade_date, close_native, currency, fx_rate_to_gbp, source)
               values (${id}, '2026-12-07', 'NaN', 'GBP', 1, 'test')`,
      ).rejects.toThrow(/prices_close_native_not_nan/);
      await expect(
        db.sql`insert into position_snapshots (captured_at, instrument_id, quantity, avg_price, current_price, currency, fx_rate_to_gbp)
               values (now(), ${id}, 1, 1, 1, 'GBP', 'NaN')`,
      ).rejects.toThrow(/not_nan/);
      const [row] = await db.sql<{ open: string }[]>`
        select count(*) as open from information_schema.columns c
        where c.table_schema = 'public' and c.data_type = 'numeric' and c.is_generated = 'NEVER'
          and c.table_name not like 'pg_%'
          and not exists (
            select 1 from pg_constraint k join pg_class r on r.oid = k.conrelid
            where r.relname = c.table_name and k.conname = c.table_name || '_' || c.column_name || '_not_nan')`;
      expect(Number(row!.open), 'numeric columns without a NaN check').toBe(0);
    });

    it('rejects a policy limit written as a whole percent', async () => {
      await expect(db.sql`
        insert into policy_versions (proposed_at, effective_from, max_position_at_cost, max_position_after_growth,
          max_sector, max_satellites_total, max_satellite_count, min_position_gbp, rebalance_band)
        values ('2026-01-01T00:00:00Z', '2026-02-01', 5, 0.15, 0.35, 0.3, 5, 500, 0.05)`).rejects.toThrow(
        /check constraint/,
      ); // 5% written as 5
    });

    it('generates the watchlist maximum buy price from its inputs', async () => {
      const id = await instrument('WATCH');
      await db.sql`insert into watchlist (instrument_id, intrinsic_value, mos_target) values (${id}, 200, 0.25)`;
      const [w] = await db.sql<
        { max_buy_price: string }[]
      >`select max_buy_price from watchlist where instrument_id = ${id}`;
      expect(Number(w!.max_buy_price)).toBe(150);
    });
  });

  describe('policy cooling period', () => {
    const insertPolicy = (proposedAt: string, effectiveFrom: string) => db.sql`
      insert into policy_versions (proposed_at, effective_from, max_position_at_cost, max_position_after_growth,
        max_sector, max_satellites_total, max_satellite_count, min_position_gbp, rebalance_band)
      values (${proposedAt}, ${effectiveFrom}, 0.1, 0.15, 0.35, 0.3, 5, 500, 0.05)`;

    it('cannot take effect today', async () => {
      await expect(insertPolicy('2026-12-08T09:00:00Z', '2026-12-08')).rejects.toThrow(/cooling_period/);
      await expect(insertPolicy('2026-12-08T09:00:00Z', '2026-12-21')).rejects.toThrow(/cooling_period/);
    });

    it('can take effect fourteen days after it was proposed', async () => {
      await expect(insertPolicy('2026-12-08T09:00:00Z', '2026-12-22')).resolves.toBeDefined();
    });
  });

  describe('uniqueness with nulls', () => {
    it('allows only one portfolio-level metrics row per date', async () => {
      const insert = () => db.sql`
        insert into metrics_daily (as_of_date, instrument_id, weight, code_version) values ('2026-12-08', null, 1, 'test')`;
      await insert();
      await expect(insert()).rejects.toThrow(/metrics_daily_key/);
    });

    it('rejects a duplicate filing that has no item number', async () => {
      const id = await instrument('FILE');
      const insert = () => db.sql`
        insert into filings (instrument_id, filed_at, form_type) values (${id}, '2026-11-14T21:05:00Z', 'NT 10-Q')`;
      await insert();
      await expect(insert()).rejects.toThrow(/duplicate key/);
    });
  });

  describe('correlation_250d', () => {
    async function series(id: number, days: number, f: (t: number) => number) {
      const rows = Array.from({ length: days }, (_, t) => {
        const d = new Date();
        d.setUTCDate(d.getUTCDate() - (days - t));
        return {
          instrument_id: id,
          trade_date: d.toISOString().slice(0, 10),
          close_native: f(t),
          currency: 'GBP',
          fx_rate_to_gbp: 1,
          source: 'test',
        };
      });
      await db.sql`insert into prices ${db.sql(rows)}`;
    }

    it('returns a pair only with at least 200 overlapping returns', async () => {
      const a = await instrument('CORA', 'GBP');
      const b = await instrument('CORB', 'GBP');
      const c = await instrument('CORC', 'GBP');
      const wave = (t: number) => 100 * Math.exp(0.02 * Math.sin(t / 3) + 0.001 * t);
      await series(a, 260, wave);
      await series(b, 260, (t) => wave(t) * 1.5); // the same returns: ρ = 1
      await series(c, 100, wave); // too short to say anything
      await db.sql`refresh materialized view correlation_250d`;
      const rows = await db.sql<{ i: string; j: string; rho: number; n: string }[]>`
        select i, j, rho, n from correlation_250d where i in (${a}, ${b}, ${c}) and j in (${a}, ${b}, ${c})`;
      expect(rows).toHaveLength(1);
      expect(Number(rows[0]!.i)).toBe(a);
      expect(Number(rows[0]!.j)).toBe(b);
      expect(rows[0]!.rho).toBeCloseTo(1, 10);
      expect(Number(rows[0]!.n)).toBe(259);
    });
  });
});
