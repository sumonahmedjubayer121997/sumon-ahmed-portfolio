import {
  annualisedVolatility,
  breachKey,
  covarianceMatrix,
  drawdowns,
  evaluatePolicy,
  gbp,
  historicalTailRisk,
  logReturns,
  londonDate,
  pct,
  portfolioVolatility,
  riskContributionShares,
  rollingSums,
  TRADING_DAYS_PER_YEAR,
  weightsFromValues,
  type Breach,
  type PolicyHolding,
  type PolicyLimits,
} from '@isa/domain';
import type { Sql } from '@isa/db';

/** Fewer daily returns than this and a volatility or correlation figure is noise; it is stored as null. */
export const MIN_OBSERVATIONS = 200;
/** Expected shortfall: the worst 5% of 21-trading-day (roughly one month) outcomes. */
export const ES_CONFIDENCE = 0.95;
export const ES_HORIZON_DAYS = 21;

export interface ComputeOptions {
  codeVersion: string;
}

export interface ComputeSummary {
  status: 'computed' | 'no-data';
  asOfDate: string | null;
  holdings: number;
  breaches: number;
  newAlerts: number;
  rowsWritten: number;
}

interface HoldingRow {
  instrument_id: string;
  ticker: string;
  sector: string | null;
  is_core: boolean;
  value_gbp: string;
  cost_gbp: string;
}

interface MetricRow {
  as_of_date: string;
  instrument_id: string | null;
  value_gbp: number;
  cost_gbp: number;
  weight: number | null;
  weight_at_cost: number | null;
  target: number | null;
  drift: number | null;
  within_band: boolean | null;
  vol_annualised: number | null;
  drawdown: number | null;
  risk_share: number | null;
  expected_shortfall_gbp: number | null;
  observations: number;
  code_version: string;
}

interface PolicyRow {
  id: string;
  max_position_at_cost: string;
  max_position_after_growth: string;
  max_sector: string;
  max_satellites_total: string;
  max_satellite_count: number;
  min_position_gbp: string;
  rebalance_band: string;
}

/**
 * Rebuilds every derived table from raw data. Pure arithmetic lives in @isa/domain; this function only
 * reads, aligns and writes. Safe to run any number of times: each run replaces the rows for its date.
 *
 * Risk figures use prices in pounds (close_gbp), because a sterling investor bears the currency risk too.
 * Portfolio-level history (the underwater series, expected shortfall) holds today's holdings at today's
 * weights back through their price history, rebalanced daily.
 */
export async function computeAll(sql: Sql, { codeVersion }: ComputeOptions): Promise<ComputeSummary> {
  const [latest] = await sql<
    { captured_at: Date | null }[]
  >`select max(captured_at) as captured_at from position_snapshots`;
  if (!latest?.captured_at) {
    return { status: 'no-data', asOfDate: null, holdings: 0, breaches: 0, newAlerts: 0, rowsWritten: 0 };
  }
  const capturedAt = latest.captured_at;
  const asOfDate = londonDate(capturedAt);

  const holdings = await sql<HoldingRow[]>`
    select s.instrument_id, i.ticker, i.sector, i.is_core,
           s.value_gbp::text as value_gbp,
           (s.quantity * s.avg_price * s.fx_rate_to_gbp)::text as cost_gbp
    from position_snapshots s
    join instruments i on i.id = s.instrument_id
    where s.captured_at = ${capturedAt} and s.quantity > 0
    order by i.ticker`;

  const ids = holdings.map((h) => h.instrument_id);
  const values = holdings.map((h) => Number(h.value_gbp));
  const costs = holdings.map((h) => Number(h.cost_gbp));
  const totalValue = values.reduce((a, b) => a + b, 0);
  const totalCost = costs.reduce((a, b) => a + b, 0);
  const weights = totalValue > 0 ? weightsFromValues(values) : values.map(() => null);
  const weightsAtCost = totalCost > 0 ? weightsFromValues(costs) : costs.map(() => null);

  // ---------- prices, in pounds, for every holding ----------
  const priceRows = ids.length
    ? await sql<{ instrument_id: string; trade_date: string; close_gbp: string }[]>`
        select instrument_id, trade_date::text as trade_date, close_gbp::text as close_gbp
        from prices
        where instrument_id in ${sql(ids)} and trade_date <= ${asOfDate}
        order by instrument_id, trade_date`
    : [];
  const series = new Map<string, Map<string, number>>(ids.map((id) => [id, new Map()]));
  for (const r of priceRows) series.get(r.instrument_id)!.set(r.trade_date, Number(r.close_gbp));

  // ---------- per-holding figures ----------
  const perHolding = ids.map((id) => {
    const closes = [...series.get(id)!.values()].slice(-(TRADING_DAYS_PER_YEAR + 1));
    const returns = closes.length >= 2 ? logReturns(closes) : [];
    return {
      vol: returns.length >= MIN_OBSERVATIONS ? annualisedVolatility(returns) : null,
      drawdown: closes.length ? drawdowns(closes).at(-1)! : null,
      observations: returns.length,
    };
  });

  // ---------- aligned history: dates on which every holding has a price ----------
  const commonDates = ids.length
    ? [...series.get(ids[0]!)!.keys()].filter((d) => ids.every((id) => series.get(id)!.has(d))).sort()
    : [];
  const aligned = ids.map((id) => commonDates.map((d) => series.get(id)!.get(d)!));

  // Risk contributions and portfolio volatility from the last year of aligned returns.
  let riskShares: (number | null)[] = ids.map(() => null);
  let portfolioVol: number | null = null;
  let riskObservations = 0;
  const lastYear = aligned.map((closes) => closes.slice(-(TRADING_DAYS_PER_YEAR + 1)));
  if (weights.every((w) => w !== null) && (lastYear[0]?.length ?? 0) - 1 >= MIN_OBSERVATIONS) {
    const returns = lastYear.map((closes) => logReturns(closes));
    riskObservations = returns[0]!.length;
    const cov = covarianceMatrix(returns, TRADING_DAYS_PER_YEAR);
    const w = weights as number[];
    portfolioVol = portfolioVolatility(w, cov);
    riskShares = portfolioVol > 0 ? riskContributionShares(w, cov) : ids.map(() => null);
  }

  // Constant-weight index over the full aligned history: the underwater series and expected shortfall.
  const index: { date: string; value: number }[] = [];
  if (weights.every((w) => w !== null) && commonDates.length >= 2) {
    let value = 1;
    index.push({ date: commonDates[0]!, value });
    for (let t = 1; t < commonDates.length; t++) {
      const r = ids.reduce((s, _, i) => s + (weights[i] as number) * (aligned[i]![t]! / aligned[i]![t - 1]! - 1), 0);
      value *= 1 + r;
      index.push({ date: commonDates[t]!, value });
    }
  }
  const indexDrawdowns = index.length ? drawdowns(index.map((p) => p.value)) : [];
  let expectedShortfallGbp: number | null = null;
  if (index.length - 1 >= Math.max(MIN_OBSERVATIONS, ES_HORIZON_DAYS * 12)) {
    const monthly = rollingSums(logReturns(index.map((p) => p.value)), ES_HORIZON_DAYS).map((r) => Math.exp(r) - 1);
    expectedShortfallGbp = historicalTailRisk(monthly, ES_CONFIDENCE).es * totalValue;
  }

  // ---------- policy ----------
  const [policy] = await sql<PolicyRow[]>`
    select id, max_position_at_cost::text, max_position_after_growth::text, max_sector::text,
           max_satellites_total::text, max_satellite_count, min_position_gbp::text, rebalance_band::text
    from policy_versions
    where effective_from <= ${asOfDate}
    order by effective_from desc, id desc
    limit 1`;
  const targets = new Map<string, number>();
  if (policy) {
    for (const t of await sql<{ instrument_id: string; target: string }[]>`
      select instrument_id, target::text from targets where policy_version_id = ${policy.id}`) {
      targets.set(t.instrument_id, Number(t.target));
    }
  }
  const hasTargets = targets.size > 0;
  const band = policy ? Number(policy.rebalance_band) : null;

  let breaches: Breach[] = [];
  if (policy && totalValue > 0) {
    const limits: PolicyLimits = {
      maxPositionAtCost: pct(Number(policy.max_position_at_cost)),
      maxPositionAfterGrowth: pct(Number(policy.max_position_after_growth)),
      maxSector: pct(Number(policy.max_sector)),
      maxSatellitesTotal: pct(Number(policy.max_satellites_total)),
      maxSatelliteCount: policy.max_satellite_count,
      minPositionGbp: gbp(Number(policy.min_position_gbp)),
      rebalanceBand: pct(Number(policy.rebalance_band)),
    };
    const policyHoldings: PolicyHolding[] = holdings.map((h, i) => ({
      instrumentId: Number(h.instrument_id),
      ticker: h.ticker,
      valueGbp: gbp(values[i]!),
      weight: pct(weights[i] ?? 0),
      weightAtCost: pct(weightsAtCost[i] ?? 0),
      sector: h.sector,
      isCore: h.is_core,
      target: hasTargets ? pct(targets.get(h.instrument_id) ?? 0) : null,
    }));
    breaches = evaluatePolicy(policyHoldings, limits);
  }

  // ---------- write, in one transaction ----------
  let rowsWritten = 0;
  let newAlerts = 0;
  await sql.begin(async (tx) => {
    await tx`delete from metrics_daily where as_of_date = ${asOfDate}`;
    const metricRows: MetricRow[] = holdings.map((h, i) => {
      const w = weights[i];
      const target = hasTargets ? (targets.get(h.instrument_id) ?? 0) : null;
      const drift = w !== null && w !== undefined && target !== null ? w - target : null;
      return {
        as_of_date: asOfDate,
        instrument_id: h.instrument_id,
        value_gbp: values[i]!,
        cost_gbp: costs[i]!,
        weight: w ?? null,
        weight_at_cost: weightsAtCost[i] ?? null,
        target,
        drift,
        within_band: drift !== null && band !== null ? Math.abs(drift) <= band : null,
        vol_annualised: perHolding[i]!.vol,
        drawdown: perHolding[i]!.drawdown,
        risk_share: riskShares[i] ?? null,
        expected_shortfall_gbp: null,
        observations: perHolding[i]!.observations,
        code_version: codeVersion,
      };
    });
    metricRows.push({
      as_of_date: asOfDate,
      instrument_id: null, // the whole portfolio
      value_gbp: totalValue,
      cost_gbp: totalCost,
      weight: totalValue > 0 ? 1 : null,
      weight_at_cost: totalCost > 0 ? 1 : null,
      target: null,
      drift: null,
      within_band: null,
      vol_annualised: portfolioVol,
      drawdown: indexDrawdowns.at(-1) ?? null,
      risk_share: portfolioVol ? 1 : null,
      expected_shortfall_gbp: expectedShortfallGbp,
      observations: riskObservations,
      code_version: codeVersion,
    });
    rowsWritten += (await tx`insert into metrics_daily ${tx(metricRows)}`).count;

    await tx`delete from portfolio_index_daily`;
    if (index.length) {
      const indexRows = index.map((p, t) => ({
        trade_date: p.date,
        index_value: p.value,
        drawdown: indexDrawdowns[t]!,
        code_version: codeVersion,
      }));
      // Insert in chunks: ten years is ~2,500 rows and each row is four parameters.
      for (let i = 0; i < indexRows.length; i += 1000) {
        rowsWritten += (await tx`insert into portfolio_index_daily ${tx(indexRows.slice(i, i + 1000))}`).count;
      }
    }

    // Breaches: notify once, when a breach first appears, never on every run while it persists.
    const previous = await tx<{ rule: string; instrument_id: string | null; subject: string }[]>`
      select rule, instrument_id, subject from breaches_daily
      where as_of_date = (select max(as_of_date) from breaches_daily where as_of_date <= ${asOfDate})`;
    const previousKeys = new Set(
      previous.map((b) =>
        breachKey({
          rule: b.rule as Breach['rule'],
          instrumentId: b.instrument_id === null ? null : Number(b.instrument_id),
          subject: b.subject,
        }),
      ),
    );
    await tx`delete from breaches_daily where as_of_date = ${asOfDate}`;
    if (breaches.length && policy) {
      rowsWritten += (
        await tx`insert into breaches_daily ${tx(
          breaches.map((b) => ({
            as_of_date: asOfDate,
            rule: b.rule,
            instrument_id: b.instrumentId,
            subject: b.subject,
            limit_value: b.limit,
            actual_value: b.actual,
            message: b.message,
            policy_version_id: policy.id,
            code_version: codeVersion,
          })),
        )}`
      ).count;
    }
    for (const b of breaches) {
      const key = breachKey(b);
      if (previousKeys.has(key)) continue;
      const [open] = await tx`select 1 from alerts where breach_key = ${key} and acknowledged_at is null limit 1`;
      if (open) continue;
      await tx`
        insert into alerts (rule, breach_key, instrument_id, severity, message)
        values (${b.rule}, ${key}, ${b.instrumentId}, 'warn', ${b.message})`;
      newAlerts++;
    }
  });

  // Concurrently: the risk screen keeps reading the previous matrix while the new one is built, instead of waiting
  // on a lock (guide chapter 35). Needs the unique index on (i, j), which migration 0001 creates.
  await sql`refresh materialized view concurrently correlation_250d`;

  return { status: 'computed', asOfDate, holdings: holdings.length, breaches: breaches.length, newAlerts, rowsWritten };
}
