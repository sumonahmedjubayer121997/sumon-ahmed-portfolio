import type { HoldingRow } from '@isa/domain';
import type { Sql } from '@isa/db';

interface Row {
  instrument_id: string;
  ticker: string;
  name: string;
  sector: string | null;
  theme: string | null;
  is_core: boolean;
  currency: string;
  quantity: number;
  avg_price: number;
  current_price: number;
  value_gbp: number;
  cost_gbp: number;
  weight: number | null;
  weight_at_cost: number | null;
  target: number | null;
  drift: number | null;
  within_band: boolean | null;
  vol_annualised: number | null;
  risk_share: number | null;
}

/**
 * Positions in the latest snapshot, joined to the metrics computed for them. Value and cost come from the
 * snapshot (raw data); weights, drift and risk from metrics_daily (stored, computed once). Nothing is derived
 * here beyond the unrealised gain, which is a subtraction of two stored figures.
 */
export async function loadHoldingRows(sql: Sql, asOfDate: string | null, instrumentId?: number): Promise<HoldingRow[]> {
  const rows = await sql<Row[]>`
    select s.instrument_id, i.ticker, i.name, i.sector, i.theme, i.is_core, trim(s.currency) as currency,
           s.quantity::float8 as quantity, s.avg_price::float8 as avg_price, s.current_price::float8 as current_price,
           s.value_gbp::float8 as value_gbp, (s.quantity * s.avg_price * s.fx_rate_to_gbp)::float8 as cost_gbp,
           m.weight::float8 as weight, m.weight_at_cost::float8 as weight_at_cost, m.target::float8 as target,
           m.drift::float8 as drift, m.within_band, m.vol_annualised::float8 as vol_annualised,
           m.risk_share::float8 as risk_share
    from position_snapshots s
    join instruments i on i.id = s.instrument_id
    left join metrics_daily m on m.instrument_id = s.instrument_id and m.as_of_date = ${asOfDate}
    where s.captured_at = (select max(captured_at) from position_snapshots)
      and s.quantity > 0
      ${instrumentId === undefined ? sql`` : sql`and s.instrument_id = ${instrumentId}`}
    order by s.value_gbp desc, i.ticker`;
  return rows.map((r) => ({
    instrumentId: Number(r.instrument_id),
    ticker: r.ticker,
    name: r.name,
    sector: r.sector,
    theme: r.theme,
    isCore: r.is_core,
    currency: r.currency,
    quantity: r.quantity,
    avgPrice: r.avg_price,
    currentPrice: r.current_price,
    valueGbp: r.value_gbp,
    costGbp: r.cost_gbp,
    unrealisedGbp: r.value_gbp - r.cost_gbp,
    unrealisedPct: r.cost_gbp > 0 ? r.value_gbp / r.cost_gbp - 1 : 0,
    weight: r.weight,
    weightAtCost: r.weight_at_cost,
    target: r.target,
    drift: r.drift,
    withinBand: r.within_band,
    volAnnualised: r.vol_annualised,
    riskShare: r.risk_share,
  }));
}
