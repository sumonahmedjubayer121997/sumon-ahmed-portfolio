import type { ApiResponse, WatchlistData } from '@isa/domain';
import type { Sql } from '@isa/db';
import { buildMeta, loadProvenance } from '../meta';

/** Within 5% above the maximum buy price, or anywhere below it, counts as near. */
export const NEAR_THRESHOLD = 0.05;

/**
 * "Is anything near my maximum buy price?" Not answerable from any of the original six endpoints, which all
 * describe what is held, so it is the one added endpoint (docs/DECISIONS.md D-024).
 */
export async function getWatchlist(sql: Sql, now: Date, buildVersion: string): Promise<ApiResponse<WatchlistData>> {
  const rows = await sql<
    {
      instrument_id: string;
      ticker: string;
      name: string;
      currency: string;
      last_close: number | null;
      last_close_date: string | null;
      intrinsic_value: number | null;
      mos_target: number | null;
      max_buy_price: number | null;
      last_reviewed: string | null;
      thesis: string | null;
    }[]
  >`
    select w.instrument_id, i.ticker, i.name, trim(i.currency) as currency,
           p.close_native::float8 as last_close, p.trade_date::text as last_close_date,
           w.intrinsic_value::float8, w.mos_target::float8, w.max_buy_price::float8,
           w.last_reviewed::text, w.thesis
    from watchlist w
    join instruments i on i.id = w.instrument_id
    left join lateral (
      select close_native, trade_date from prices where instrument_id = w.instrument_id
      order by trade_date desc limit 1
    ) p on true
    order by i.ticker`;
  const items = rows.map((r) => {
    const distance = r.last_close !== null && r.max_buy_price ? r.last_close / r.max_buy_price - 1 : null;
    return {
      instrumentId: Number(r.instrument_id),
      ticker: r.ticker,
      name: r.name,
      currency: r.currency,
      lastClose: r.last_close,
      lastCloseDate: r.last_close_date,
      intrinsicValue: r.intrinsic_value,
      mosTarget: r.mos_target,
      maxBuyPrice: r.max_buy_price,
      distance,
      near: distance !== null && distance <= NEAR_THRESHOLD,
      lastReviewed: r.last_reviewed,
      thesis: r.thesis,
    };
  });
  items.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  const candidates = await sql<{ instrument_id: string; ticker: string; name: string }[]>`
    select id as instrument_id, ticker, name from instruments
    where id not in (select instrument_id from watchlist) order by ticker`;
  return {
    data: {
      nearThreshold: NEAR_THRESHOLD,
      items,
      candidates: candidates.map((c) => ({ instrumentId: Number(c.instrument_id), ticker: c.ticker, name: c.name })),
    },
    meta: {
      ...buildMeta(await loadProvenance(sql), now, buildVersion, false),
      ...(items.length ? {} : { notice: { code: 'NO_DATA' as const, message: 'Nothing on the watchlist yet.' } }),
    },
  };
}
