import type { AllocationData, ApiResponse } from '@isa/domain';
import type { Sql } from '@isa/db';
import { buildMeta, loadProvenance } from '../meta';
import { londonDate } from '@isa/domain';

/** "Where have I drifted from target?" By instrument and by my own themes, with the policy that defines target. */
export async function getAllocation(sql: Sql, now: Date, buildVersion: string): Promise<ApiResponse<AllocationData>> {
  const p = await loadProvenance(sql);
  const asOf = p.asOfDate ?? londonDate(now);
  const [policy] = await sql<
    {
      id: string;
      proposed_at: Date;
      effective_from: string;
      note: string | null;
      max_position_at_cost: number;
      max_position_after_growth: number;
      max_sector: number;
      max_satellites_total: number;
      max_satellite_count: number;
      min_position_gbp: number;
      rebalance_band: number;
    }[]
  >`
    select id, proposed_at, effective_from::text, note,
           max_position_at_cost::float8, max_position_after_growth::float8, max_sector::float8,
           max_satellites_total::float8, max_satellite_count, min_position_gbp::float8, rebalance_band::float8
    from policy_versions where effective_from <= ${asOf}
    order by effective_from desc, id desc limit 1`;
  const targets = policy
    ? await sql<{ instrument_id: string; ticker: string; target: number }[]>`
        select t.instrument_id, i.ticker, t.target::float8 as target
        from targets t join instruments i on i.id = t.instrument_id
        where t.policy_version_id = ${policy.id} order by t.target desc, i.ticker`
    : [];
  const pending = await sql<{ id: string; proposed_at: Date; effective_from: string; note: string | null }[]>`
    select id, proposed_at, effective_from::text, note from policy_versions
    where effective_from > ${asOf} order by effective_from, id`;

  const rows = p.asOfDate
    ? await sql<
        {
          instrument_id: string;
          ticker: string;
          theme: string | null;
          domicile: string | null;
          weight: number;
          target: number | null;
          drift: number | null;
          within_band: boolean | null;
        }[]
      >`
        select m.instrument_id, i.ticker, i.theme, trim(i.domicile) as domicile, m.weight::float8 as weight, m.target::float8 as target,
               m.drift::float8 as drift, m.within_band
        from metrics_daily m join instruments i on i.id = m.instrument_id
        where m.as_of_date = ${p.asOfDate}
        order by abs(coalesce(m.drift, 0)) desc, i.ticker`
    : [];
  const domiciles = new Map<string, number>();
  for (const r of rows)
    domiciles.set(r.domicile ?? 'Unknown', (domiciles.get(r.domicile ?? 'Unknown') ?? 0) + r.weight);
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
        ? {
            id: Number(policy.id),
            proposedAt: policy.proposed_at.toISOString(),
            effectiveFrom: policy.effective_from,
            note: policy.note,
            limits: {
              maxPositionAtCost: policy.max_position_at_cost,
              maxPositionAfterGrowth: policy.max_position_after_growth,
              maxSector: policy.max_sector,
              maxSatellitesTotal: policy.max_satellites_total,
              maxSatelliteCount: policy.max_satellite_count,
              minPositionGbp: policy.min_position_gbp,
              rebalanceBand: policy.rebalance_band,
            },
            targets: targets.map((t) => ({
              instrumentId: Number(t.instrument_id),
              ticker: t.ticker,
              target: t.target,
            })),
          }
        : null,
      pending: pending.map((v) => ({
        id: Number(v.id),
        proposedAt: v.proposed_at.toISOString(),
        effectiveFrom: v.effective_from,
        note: v.note,
      })),
      byInstrument: rows.map((r) => ({
        instrumentId: Number(r.instrument_id),
        ticker: r.ticker,
        weight: r.weight,
        target: r.target,
        drift: r.drift,
        withinBand: r.within_band,
      })),
      byTheme: [...themes].map(([theme, t]) => ({ theme, ...t })).sort((a, b) => b.weight - a.weight),
      byDomicile: [...domiciles].map(([country, weight]) => ({ country, weight })).sort((a, b) => b.weight - a.weight),
    },
    meta: buildMeta(p, now, buildVersion, rows.length === 0),
  };
}
