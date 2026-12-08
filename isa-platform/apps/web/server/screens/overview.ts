import { londonDate, type ApiResponse, type BreachView, type OverviewData } from '@isa/domain';
import type { Sql } from '@isa/db';
import { buildMeta, loadProvenance } from '../meta';
import { loadHoldingRows } from './holdingRows';

/** "Am I inside my policy?" The verdict first; portfolio value is deliberately secondary. */
export async function getOverview(sql: Sql, now: Date, buildVersion: string): Promise<ApiResponse<OverviewData>> {
  const p = await loadProvenance(sql);
  const today = londonDate(now);
  const upcoming = await loadUpcoming(sql, today);

  if (p.asOf === null) {
    return {
      data: {
        verdict: { inPolicy: null, breachCount: 0, policyVersionId: null, policyEffectiveFrom: null },
        breaches: [],
        value: null,
        holdings: [],
        upcoming,
      },
      meta: buildMeta(p, now, buildVersion, true),
    };
  }

  const [policy] = p.asOfDate
    ? await sql<{ id: string; effective_from: string }[]>`
        select id, effective_from::text from policy_versions
        where effective_from <= ${p.asOfDate} order by effective_from desc, id desc limit 1`
    : [];
  const breaches: BreachView[] = p.asOfDate
    ? (
        await sql<
          {
            rule: BreachView['rule'];
            instrument_id: string | null;
            subject: string;
            limit_value: number;
            actual_value: number;
            message: string;
          }[]
        >`
          select rule, instrument_id, subject, limit_value::float8, actual_value::float8, message
          from breaches_daily where as_of_date = ${p.asOfDate} order by rule, subject`
      ).map((b) => ({
        rule: b.rule,
        instrumentId: b.instrument_id === null ? null : Number(b.instrument_id),
        subject: b.subject,
        limit: b.limit_value,
        actual: b.actual_value,
        message: b.message,
      }))
    : [];

  const holdings = await loadHoldingRows(sql, p.asOfDate);
  const sparklines = await loadSparklines(
    sql,
    holdings.map((h) => h.instrumentId),
  );

  const [totals] = await sql<{ total: number; cost: number }[]>`
    select coalesce(sum(value_gbp), 0)::float8 as total,
           coalesce(sum(quantity * avg_price * fx_rate_to_gbp), 0)::float8 as cost
    from position_snapshots where captured_at = ${p.asOf}`;
  const [previous] = p.asOfDate
    ? await sql<{ as_of_date: string; value_gbp: number }[]>`
        select as_of_date::text, value_gbp::float8 from metrics_daily
        where instrument_id is null and as_of_date < ${p.asOfDate} order by as_of_date desc limit 1`
    : [];
  const [cash] = await sql<
    { free: number }[]
  >`select free::float8 from cash_snapshots order by captured_at desc limit 1`;

  const total = totals!.total;
  return {
    data: {
      verdict: {
        // No policy in force, or nothing held: no verdict can honestly be given.
        inPolicy: policy && holdings.length ? breaches.length === 0 : null,
        breachCount: breaches.length,
        policyVersionId: policy ? Number(policy.id) : null,
        policyEffectiveFrom: policy?.effective_from ?? null,
      },
      breaches,
      value: {
        totalGbp: total,
        costGbp: totals!.cost,
        cashGbp: cash?.free ?? null,
        changeGbp: previous ? total - previous.value_gbp : null,
        changePct: previous && previous.value_gbp > 0 ? total / previous.value_gbp - 1 : null,
        changeSince: previous?.as_of_date ?? null,
      },
      holdings: holdings.map((h) => ({
        instrumentId: h.instrumentId,
        ticker: h.ticker,
        name: h.name,
        valueGbp: h.valueGbp,
        weight: h.weight ?? (total > 0 ? h.valueGbp / total : 0),
        sparkline: sparklines.get(h.instrumentId) ?? [],
      })),
      upcoming,
    },
    meta: buildMeta(p, now, buildVersion, holdings.length === 0),
  };
}

async function loadSparklines(sql: Sql, ids: number[]): Promise<Map<number, number[]>> {
  const out = new Map<number, number[]>();
  if (!ids.length) return out;
  // The newest 30 closes per holding, each read backwards through the (instrument_id, trade_date) primary key.
  // Ranking every holding's whole history to keep 30 rows sorted 252,000 rows at 100 holdings and ten years
  // (found by npm run bench:scale, step 50); this reads 30 per holding whatever the history's length.
  const rows = await sql<{ instrument_id: string; close: number }[]>`
    select h.id as instrument_id, recent.close::float8 as close
    from unnest(${ids}::bigint[]) as h(id)
    cross join lateral (
      select trade_date, close_native as close from prices
      where instrument_id = h.id order by trade_date desc limit 30
    ) recent
    order by h.id, recent.trade_date`;
  for (const r of rows) {
    const id = Number(r.instrument_id);
    out.set(id, [...(out.get(id) ?? []), r.close]);
  }
  return out;
}

async function loadUpcoming(sql: Sql, today: string): Promise<OverviewData['upcoming']> {
  const rows = await sql<{ due: string; which: string; ticker: string | null; instrument_id: string | null }[]>`
    select r.due::text, r.which, i.ticker, j.instrument_id
    from journal j
    cross join lateral (values (j.review_6m, '6-month'), (j.review_12m, '12-month')) as r(due, which)
    left join instruments i on i.id = j.instrument_id
    where j.outcome is null and r.due between ${today}::date and ${today}::date + 7
    order by r.due, j.id`;
  return rows.map((r) => ({
    date: r.due,
    kind: 'journal_review' as const,
    label: `${r.which} review${r.ticker ? ` of ${r.ticker}` : ''}`,
    instrumentId: r.instrument_id === null ? null : Number(r.instrument_id),
  }));
}
