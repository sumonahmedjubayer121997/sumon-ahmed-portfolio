import type { ApiResponse, HoldingsData } from '@isa/domain';
import type { Sql } from '@isa/db';
import { buildMeta, loadProvenance } from '../meta';
import { loadHoldingRows } from './holdingRows';

/** "What do I own, and in what proportion?" */
export async function getHoldings(sql: Sql, now: Date, buildVersion: string): Promise<ApiResponse<HoldingsData>> {
  const p = await loadProvenance(sql);
  const holdings = p.asOf ? await loadHoldingRows(sql, p.asOfDate) : [];
  const totals = holdings.reduce(
    (t, h) => ({
      valueGbp: t.valueGbp + h.valueGbp,
      costGbp: t.costGbp + h.costGbp,
      unrealisedGbp: t.unrealisedGbp + h.unrealisedGbp,
    }),
    { valueGbp: 0, costGbp: 0, unrealisedGbp: 0 },
  );
  return { data: { holdings, totals }, meta: buildMeta(p, now, buildVersion, holdings.length === 0) };
}
