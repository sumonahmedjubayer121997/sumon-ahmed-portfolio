import { isStale, type ApiMeta } from '@isa/domain';
import type { Sql } from '@isa/db';

export interface Provenance {
  /** The latest snapshot, or null before anything has been collected. */
  asOf: Date | null;
  /** The as-of date of the latest computation, yyyy-mm-dd. */
  asOfDate: string | null;
  computedAt: Date | null;
  codeVersion: string | null;
  /** Consecutive failed collect runs, newest first, up to the latest that succeeded. */
  failingRuns: number;
  sample: boolean;
}

export async function loadProvenance(sql: Sql): Promise<Provenance> {
  const [row] = await sql<
    {
      as_of: Date | null;
      as_of_date: string | null;
      computed_at: Date | null;
      code_version: string | null;
      failing_runs: number;
      sample: boolean | null;
    }[]
  >`
    select
      (select max(captured_at) from position_snapshots) as as_of,
      m.as_of_date::text as as_of_date, m.computed_at, m.code_version,
      (select count(*)::int from (
         select sum(case when status = 'ok' then 1 else 0 end) over (order by started_at desc) as oks
         from (select status, started_at from ingest_runs
               where kind = 'collect' and status <> 'running' order by started_at desc limit 50) recent
       ) r where r.oks = 0) as failing_runs,
      (select bool_and(source = 'sample') from position_snapshots
       where captured_at = (select max(captured_at) from position_snapshots)) as sample
    from (select 1) one
    left join lateral (
      select as_of_date, computed_at, code_version from metrics_daily
      where instrument_id is null order by as_of_date desc limit 1
    ) m on true`;
  return {
    asOf: row?.as_of ?? null,
    asOfDate: row?.as_of_date ?? null,
    computedAt: row?.computed_at ?? null,
    codeVersion: row?.code_version ?? null,
    failingRuns: row?.failing_runs ?? 0,
    sample: row?.sample ?? false,
  };
}

/**
 * The meta block every response carries (requirement N1). Staleness is decided here, on the server, which
 * knows the collection schedule. NO_DATA means working and empty; STALE_DATA means data exists but a
 * scheduled run is overdue.
 */
export function buildMeta(p: Provenance, now: Date, buildVersion: string, empty: boolean): ApiMeta {
  const stale = p.asOf !== null && isStale(p.asOf, now);
  let notice: ApiMeta['notice'] = null;
  if (empty || p.asOf === null) {
    notice = { code: 'NO_DATA', message: 'Nothing has been collected yet. The first scheduled run will fill this in.' };
  } else if (stale) {
    notice = {
      code: 'STALE_DATA',
      message: `The latest data is from ${p.asOf.toISOString()}; a scheduled collection is overdue.`,
    };
  }
  return {
    asOf: p.asOf?.toISOString() ?? null,
    computedAt: p.computedAt?.toISOString() ?? null,
    codeVersion: p.codeVersion ?? buildVersion,
    stale,
    failingRuns: p.failingRuns,
    sample: p.sample,
    notice,
  };
}
