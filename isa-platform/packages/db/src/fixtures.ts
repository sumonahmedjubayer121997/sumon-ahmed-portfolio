import type { Sql } from './client';

/**
 * Deterministic test data for the database-backed tests in apps/compute and apps/web. Prices are smooth
 * synthetic waves on weekdays; nothing here is real, and nothing here is used outside tests.
 */

export interface FixtureHolding {
  ticker: string;
  isCore: boolean;
  sector: string;
  theme?: string;
  quantity: number;
  avgPrice: number;
  /** Daily wiggle; larger means more volatile. */
  amplitude: number;
  phase: number;
}

export const FIXTURE_AS_OF = '2026-12-07';
export const FIXTURE_CAPTURED_AT = '2026-12-07T16:37:00Z';

export const FIXTURE_PORTFOLIO: FixtureHolding[] = [
  {
    ticker: 'CORE',
    isCore: true,
    sector: 'Diversified',
    theme: 'Core index',
    quantity: 700,
    avgPrice: 90,
    amplitude: 0.01,
    phase: 0,
  },
  {
    ticker: 'CALM',
    isCore: false,
    sector: 'Utilities',
    theme: 'Income',
    quantity: 100,
    avgPrice: 95,
    amplitude: 0.005,
    phase: 1,
  },
  {
    ticker: 'WILD',
    isCore: false,
    sector: 'Technology',
    theme: 'Growth',
    quantity: 100,
    avgPrice: 80,
    amplitude: 0.05,
    phase: 2,
  },
];

/** Weekday dates ending on `end`, oldest first. */
export function weekdays(end: string, count: number): string[] {
  const out: string[] = [];
  const d = new Date(`${end}T00:00:00Z`);
  while (out.length < count) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) out.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

/** Instruments, `days` of prices ending on FIXTURE_AS_OF, and one snapshot at FIXTURE_CAPTURED_AT. Returns ids. */
export async function loadFixturePortfolio(
  sql: Sql,
  holdings: FixtureHolding[] = FIXTURE_PORTFOLIO,
  days = 300,
): Promise<number[]> {
  const dates = weekdays(FIXTURE_AS_OF, days);
  const ids: number[] = [];
  for (const f of holdings) {
    const [row] = await sql<{ id: string }[]>`
      insert into instruments (ticker, broker_ticker, name, currency, sector, theme, is_core)
      values (${f.ticker}, ${f.ticker + '_EQ'}, ${f.ticker + ' (fixture)'}, 'GBP', ${f.sector}, ${f.theme ?? null}, ${f.isCore})
      returning id`;
    const id = Number(row!.id);
    ids.push(id);
    const rows = dates.map((trade_date, t) => ({
      instrument_id: id,
      trade_date,
      close_native: 100 * Math.exp(f.amplitude * Math.sin(t * 0.7 + f.phase) + 0.0003 * t),
      currency: 'GBP',
      fx_rate_to_gbp: 1,
      source: 'fixture',
    }));
    for (let i = 0; i < rows.length; i += 500) await sql`insert into prices ${sql(rows.slice(i, i + 500))}`;
    await sql`
      insert into position_snapshots (captured_at, instrument_id, quantity, avg_price, current_price, currency, fx_rate_to_gbp, source)
      values (${FIXTURE_CAPTURED_AT}, ${id}, ${f.quantity}, ${f.avgPrice}, ${rows.at(-1)!.close_native}, 'GBP', 1, 'fixture')`;
  }
  return ids;
}

/** A policy in force since 2026-10-15, with optional targets by instrument id. Returns its id. */
export async function loadFixturePolicy(sql: Sql, targets: Record<number, number> = {}): Promise<number> {
  const [p] = await sql<{ id: string }[]>`
    insert into policy_versions (proposed_at, effective_from, max_position_at_cost, max_position_after_growth,
      max_sector, max_satellites_total, max_satellite_count, min_position_gbp, rebalance_band)
    values ('2026-10-01T00:00:00Z', '2026-10-15', 0.10, 0.15, 0.35, 0.40, 5, 500, 0.05) returning id`;
  for (const [instrumentId, target] of Object.entries(targets)) {
    await sql`insert into targets (policy_version_id, instrument_id, target) values (${p!.id}, ${instrumentId}, ${target})`;
  }
  return Number(p!.id);
}
