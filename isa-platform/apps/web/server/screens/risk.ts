import { effectiveNumberOfHoldings, type ApiResponse, type RiskData } from '@isa/domain';
import type { Sql } from '@isa/db';
import { buildMeta, loadProvenance } from '../meta';

/** "What would a bad month cost, and which holding drives it?" Ordered from easiest to act on to most context. */
export async function getRisk(sql: Sql, now: Date, buildVersion: string): Promise<ApiResponse<RiskData>> {
  const p = await loadProvenance(sql);
  const [portfolio] = p.asOfDate
    ? await sql<{ es: number | null; vol: number | null; drawdown: number | null }[]>`
        select expected_shortfall_gbp::float8 as es, vol_annualised::float8 as vol, drawdown::float8 as drawdown
        from metrics_daily where as_of_date = ${p.asOfDate} and instrument_id is null`
    : [];
  const contributions = p.asOfDate
    ? (
        await sql<{ instrument_id: string; ticker: string; weight: number; risk_share: number | null }[]>`
          select m.instrument_id, i.ticker, m.weight::float8 as weight, m.risk_share::float8 as risk_share
          from metrics_daily m join instruments i on i.id = m.instrument_id
          where m.as_of_date = ${p.asOfDate}
          order by m.risk_share desc nulls last, m.weight desc`
      ).map((r) => ({
        instrumentId: Number(r.instrument_id),
        ticker: r.ticker,
        weight: r.weight,
        riskShare: r.risk_share,
      }))
    : [];

  const held = contributions.map((c) => c.instrumentId);
  const pairs = held.length
    ? (
        await sql<{ i: string; j: string; rho: number | null; n: string }[]>`
          select i, j, rho, n from correlation_250d where i in ${sql(held)} and j in ${sql(held)} order by i, j`
      ).map((r) => ({
        i: Number(r.i),
        j: Number(r.j),
        // Postgres's corr() is null for a series that never moves; keep that, never coerce it to a number.
        // Rounding can land a hair outside [−1, 1]; the invariant holds at the boundary of the API.
        rho: r.rho === null ? null : Math.max(-1, Math.min(1, r.rho)),
        n: Number(r.n),
      }))
    : [];

  const series = await sql<{ date: string; index: number; drawdown: number }[]>`
    select trade_date::text as date, index_value::float8 as index, drawdown::float8 as drawdown
    from portfolio_index_daily order by trade_date`;
  const max = series.length ? Math.min(...series.map((s) => s.drawdown)) : null;

  return {
    data: {
      effectiveHoldings: contributions.length ? effectiveNumberOfHoldings(contributions.map((c) => c.weight)) : null,
      expectedShortfall: {
        gbp: portfolio?.es ?? null,
        confidence: 0.95,
        horizonTradingDays: 21,
        method: 'historical-simulation',
      },
      portfolioVolAnnualised: portfolio?.vol ?? null,
      contributions,
      correlation: { instruments: contributions.map((c) => ({ id: c.instrumentId, ticker: c.ticker })), pairs },
      drawdown: { current: portfolio?.drawdown ?? null, max, series: [...series] },
      stress: [],
    },
    meta: buildMeta(p, now, buildVersion, contributions.length === 0),
  };
}
