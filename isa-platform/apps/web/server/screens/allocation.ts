import type { AllocationData, ApiResponse } from '@isa/domain';
import type { Sql } from '@isa/db';
import { buildMeta, loadProvenance } from '../meta';

/** "Where have I drifted from target?" By instrument, and by my own themes. */
export async function getAllocation(sql: Sql, now: Date, buildVersion: string): Promise<ApiResponse<AllocationData>> {
  const p = await loadProvenance(sql);
  const [policy] = p.asOfDate
    ? await sql<{ id: string; effective_from: string; rebalance_band: number }[]>`
        select id, effective_from::text, rebalance_band::float8 from policy_versions
        where effective_from <= ${p.asOfDate} order by effective_from desc, id desc limit 1`
    : [];
  const rows = p.asOfDate
    ? await sql<
        {
          instrument_id: string;
          ticker: string;
          theme: string | null;
          weight: number;
          target: number | null;
          drift: number | null;
          within_band: boolean | null;
        }[]
      >`
        select m.instrument_id, i.ticker, i.theme, m.weight::float8 as weight, m.target::float8 as target,
               m.drift::float8 as drift, m.within_band
        from metrics_daily m join instruments i on i.id = m.instrument_id
        where m.as_of_date = ${p.asOfDate}
        order by abs(coalesce(m.drift, 0)) desc, i.ticker`
    : [];
  const themes = new Map<string, { weight: number; target: number | null }>();
  for (const r of rows) {
    const key = r.theme ?? 'Unassigned';
    const t = themes.get(key) ?? { weight: 0, target: null };
    t.weight += r.weight;
    if (r.target !== null) t.target = (t.target ?? 0) + r.target;
    themes.set(key, t);
  }
  return {
    data: {
      policy: policy
        ? { id: Number(policy.id), effectiveFrom: policy.effective_from, rebalanceBand: policy.rebalance_band }
        : null,
      byInstrument: rows.map((r) => ({
        instrumentId: Number(r.instrument_id),
        ticker: r.ticker,
        weight: r.weight,
        target: r.target,
        drift: r.drift,
        withinBand: r.within_band,
      })),
      byTheme: [...themes].map(([theme, t]) => ({ theme, ...t })).sort((a, b) => b.weight - a.weight),
    },
    meta: buildMeta(p, now, buildVersion, rows.length === 0),
  };
}
