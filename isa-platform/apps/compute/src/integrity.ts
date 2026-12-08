import type { Sql } from '@isa/db';

/**
 * The monthly integrity check (guide chapter 30). Security keeps others out; integrity is about the numbers being
 * right, and the most dangerous number is the plausible wrong one. Each check either passes, warns (something a
 * person should look at: a mismatch is information) or fails (a number on screen cannot be trusted).
 */
export type CheckStatus = 'ok' | 'warn' | 'fail';
export interface CheckResult {
  check: string;
  status: CheckStatus;
  detail: string;
}

const RECONCILE_TOLERANCE = 0.01; // broker's total against our sum: FX spreads and timing explain under 1%
const JUMP_LOG_RETURN = 0.25; // a daily move above ~28% is more often a split than a market
const STUCK_RUN_MINUTES = 60;
const GAP_WEEKDAYS = 3; // holidays rarely remove more than two weekdays in a row

export async function runIntegrityChecks(sql: Sql, now: Date): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  const add = (check: string, status: CheckStatus, detail: string) => results.push({ check, status, detail });

  // 1. Synthetic data never sits beside real data: every statistic over the mixture is contaminated.
  const sources = await sql<{ table: string; real: number; sample: number }[]>`
    select 'prices' as table, count(*) filter (where source <> 'sample')::int as real,
           count(*) filter (where source = 'sample')::int as sample from prices
    union all
    select 'position_snapshots', count(*) filter (where source <> 'sample')::int,
           count(*) filter (where source = 'sample')::int from position_snapshots`;
  const mixed = sources.filter((s) => s.real > 0 && s.sample > 0);
  add(
    'no-sample-beside-real',
    mixed.length ? 'fail' : 'ok',
    mixed.length
      ? `Sample rows sit beside real ones in ${mixed.map((m) => `${m.table} (${m.sample} sample, ${m.real} real)`).join(', ')}.`
      : sources.every((s) => s.real === 0)
        ? 'Sample data only (a development or demo database).'
        : 'Real data only.',
  );

  // 2. A run that never finished crashed without recording why.
  const stuck = await sql<{ id: string; kind: string; started_at: Date }[]>`
    select id, kind, started_at from ingest_runs
    where status = 'running' and started_at < ${new Date(now.getTime() - STUCK_RUN_MINUTES * 60_000)}`;
  add(
    'no-stuck-runs',
    stuck.length ? 'warn' : 'ok',
    stuck.length
      ? `${stuck.length} run(s) never finished: ${stuck.map((r) => `${r.kind} #${r.id} from ${r.started_at.toISOString()}`).join(', ')}.`
      : 'Every run finished and recorded its outcome.',
  );

  // 3. The broker's own total against our arithmetic. Surfaced, never resolved by preferring one.
  const [rec] = await sql<{ ours: number | null; free: number | null; total: number | null; at: Date | null }[]>`
    with latest as (select max(captured_at) as at from position_snapshots)
    select (select sum(value_gbp)::float8 from position_snapshots s, latest where s.captured_at = latest.at) as ours,
           c.free::float8 as free, c.total::float8 as total, latest.at
    from latest left join cash_snapshots c on c.captured_at = latest.at`;
  if (!rec?.at || rec.total === null || rec.ours === null) {
    add('reconciles-with-broker', 'ok', 'Nothing to reconcile: no snapshot with a broker total yet.');
  } else {
    const ours = rec.ours + (rec.free ?? 0);
    const gap = Math.abs(ours - rec.total) / rec.total;
    add(
      'reconciles-with-broker',
      gap > RECONCILE_TOLERANCE ? 'warn' : 'ok',
      `Our holdings plus cash £${ours.toFixed(2)} against the broker's total £${rec.total.toFixed(2)}: ` +
        `${(gap * 100).toFixed(2)}% apart${gap > RECONCILE_TOLERANCE ? '. Look for a corporate action, a currency assumption or a bug.' : '.'}`,
    );
  }

  // 4. Weights and risk shares are shares of a whole: each set sums to 1.
  const [sums] = await sql<{ weights: number | null; shares: number | null; n_shares: number; as_of: string | null }[]>`
    select sum(weight)::float8 as weights, sum(risk_share)::float8 as shares,
           count(risk_share)::int as n_shares, max(as_of_date)::text as as_of
    from metrics_daily
    where instrument_id is not null
      and as_of_date = (select max(as_of_date) from metrics_daily where instrument_id is not null)`;
  if (!sums?.as_of) {
    add('shares-sum-to-one', 'ok', 'Nothing computed yet.');
  } else {
    const bad: string[] = [];
    if (sums.weights !== null && Math.abs(sums.weights - 1) > 1e-6) bad.push(`weights sum to ${sums.weights}`);
    if (sums.n_shares > 0 && sums.shares !== null && Math.abs(sums.shares - 1) > 1e-6)
      bad.push(`risk shares sum to ${sums.shares}`);
    add(
      'shares-sum-to-one',
      bad.length ? 'fail' : 'ok',
      bad.length ? `On ${sums.as_of}: ${bad.join('; ')}.` : `Weights and risk shares on ${sums.as_of} sum to 1.`,
    );
  }

  // 5. The derived tables were rebuilt after the latest collection.
  const [fresh] = await sql<{ snap: Date | null; computed: Date | null }[]>`
    select (select max(captured_at) from position_snapshots) as snap,
           (select max(computed_at) from metrics_daily) as computed`;
  add(
    'derived-after-collected',
    fresh?.snap && (!fresh.computed || fresh.computed < fresh.snap) ? 'warn' : 'ok',
    fresh?.snap && (!fresh.computed || fresh.computed < fresh.snap)
      ? `The latest snapshot (${fresh.snap.toISOString()}) is newer than the latest computation; run npm run compute.`
      : 'The derived figures reflect the latest snapshot.',
  );

  // 6. Gaps: runs of missing weekdays in the last 60 days for anything held now.
  const gaps = await sql<{ ticker: string; gap_start: string; gap_days: number }[]>`
    with held as (
      select distinct instrument_id from position_snapshots
      where captured_at = (select max(captured_at) from position_snapshots) and quantity > 0),
    days as (
      select h.instrument_id, d::date as day
      from held h, generate_series(${new Date(now.getTime() - 60 * 86_400_000)}::date, ${now}::date - 1, '1 day') d
      where extract(isodow from d) < 6),
    missing as (
      select d.instrument_id, d.day,
             d.day - (row_number() over (partition by d.instrument_id order by d.day))::int as grp
      from days d
      left join prices p on p.instrument_id = d.instrument_id and p.trade_date = d.day
      where p.trade_date is null
        and d.day > (select min(trade_date) from prices p2 where p2.instrument_id = d.instrument_id))
    select i.ticker, min(m.day)::text as gap_start, count(*)::int as gap_days
    from missing m join instruments i on i.id = m.instrument_id
    group by i.ticker, m.instrument_id, m.grp
    having count(*) >= ${GAP_WEEKDAYS}
    order by 1, 2`;
  add(
    'no-price-gaps',
    gaps.length ? 'warn' : 'ok',
    gaps.length
      ? `Missing closes: ${gaps.map((g) => `${g.ticker} ${g.gap_days} weekdays from ${g.gap_start}`).join('; ')}. A gap is shown as a gap, never filled in.`
      : `No run of ${GAP_WEEKDAYS} or more missing weekdays in the last 60 days.`,
  );

  // 7. Implausible jumps: usually a split or a consolidation the provider did not adjust for.
  const jumps = await sql<{ ticker: string; trade_date: string; move: number }[]>`
    select i.ticker, p.trade_date::text, ln(p.close_native / prev)::float8 as move
    from (
      select instrument_id, trade_date, close_native,
             lag(close_native) over (partition by instrument_id order by trade_date) as prev
      from prices where trade_date > ${now}::date - 400) p
    join instruments i on i.id = p.instrument_id
    where prev is not null and abs(ln(p.close_native / prev)) > ${JUMP_LOG_RETURN}
    order by 2 desc limit 20`;
  add(
    'no-implausible-jumps',
    jumps.length ? 'warn' : 'ok',
    jumps.length
      ? `Daily moves over ${Math.round((Math.exp(JUMP_LOG_RETURN) - 1) * 100)}%: ${jumps.map((j) => `${j.ticker} on ${j.trade_date} (${((Math.exp(j.move) - 1) * 100).toFixed(0)}%)`).join('; ')}. Check for a split.`
      : 'No daily move larger than a split would explain in the last 400 days.',
  );

  return results;
}

/** One line per check, worst first: what a person reads in the job log or the notification. */
export function formatReport(results: readonly CheckResult[]): string {
  const rank: Record<CheckStatus, number> = { fail: 0, warn: 1, ok: 2 };
  const mark: Record<CheckStatus, string> = { fail: '✗', warn: '!', ok: '✓' };
  return [...results]
    .sort((a, b) => rank[a.status] - rank[b.status])
    .map((r) => `${mark[r.status]} ${r.check}: ${r.detail}`)
    .join('\n');
}
