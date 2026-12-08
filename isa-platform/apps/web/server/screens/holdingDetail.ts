import {
  isPriceRange,
  PRICE_RANGES,
  RANGE_TRADING_DAYS,
  sma,
  type ApiResponse,
  type HoldingDetailData,
  type PriceRange,
} from '@isa/domain';
import type { Sql } from '@isa/db';
import { HttpError } from '../http';
import { buildMeta, loadProvenance } from '../meta';
import { loadHoldingRows } from './holdingRows';

export function parseRange(value: string | null): PriceRange {
  if (value === null) return '1Y';
  if (isPriceRange(value)) return value;
  throw new HttpError('BAD_REQUEST', `range must be one of ${PRICE_RANGES.join(', ')}`);
}

/** "What is this position, and what changed?" */
export async function getHoldingDetail(
  sql: Sql,
  now: Date,
  buildVersion: string,
  ticker: string,
  range: PriceRange,
): Promise<ApiResponse<HoldingDetailData>> {
  const [inst] = await sql<
    {
      id: string;
      ticker: string;
      broker_ticker: string | null;
      isin: string | null;
      name: string;
      currency: string;
      sector: string | null;
      theme: string | null;
      is_core: boolean;
    }[]
  >`
    select id, ticker, broker_ticker, isin, name, trim(currency) as currency, sector, theme, is_core
    from instruments where ticker = ${ticker} or upper(ticker) = upper(${ticker})
    order by (ticker = ${ticker}) desc limit 1`;
  if (!inst) throw new HttpError('NOT_FOUND', `No instrument with ticker ${ticker}.`);
  const id = Number(inst.id);

  const p = await loadProvenance(sql);
  const [position] = p.asOf ? await loadHoldingRows(sql, p.asOfDate, id) : [];

  // Moving averages need history before the visible range, so compute over the full series and then slice.
  const all = await sql<{ date: string; close: number; close_gbp: number; source: string }[]>`
    select trade_date::text as date, close_native::float8 as close, close_gbp::float8 as close_gbp, source
    from prices where instrument_id = ${id} order by trade_date`;
  const closes = all.map((r) => r.close);
  const sma50 = sma(closes, 50);
  const sma200 = sma(closes, 200);
  // ALL starts when the holding was first held: five years of price for a holding bought in March would imply a
  // return that was never earned. Other ranges count trading days (price rows), not calendar days.
  const [held] = await sql<{ since: string | null }[]>`
    select least(
      (select min(trade_date) from transactions where instrument_id = ${id}),
      (select min((captured_at at time zone 'Europe/London')::date) from position_snapshots where instrument_id = ${id})
    )::text as since`;
  const heldSince = held?.since ?? null;
  const rows = all.map((r, i) => ({
    date: r.date,
    close: r.close,
    closeGbp: r.close_gbp,
    sma50: sma50[i] ?? null,
    sma200: sma200[i] ?? null,
    source: r.source,
  }));
  const sessions = RANGE_TRADING_DAYS[range];
  const prices = sessions !== null ? rows.slice(-sessions) : heldSince ? rows.filter((r) => r.date >= heldSince) : rows;

  const positionHistory = await sql<{ date: string; quantity: number }[]>`
    select distinct on (day) day::text as date, quantity::float8 as quantity
    from (
      select (captured_at at time zone 'Europe/London')::date as day, captured_at, quantity
      from position_snapshots where instrument_id = ${id}
    ) s
    order by day, captured_at desc`;

  const events = await sql<{ date: string; kind: 'filing' | 'journal'; label: string; url: string | null }[]>`
    select * from (
      select (filed_at at time zone 'Europe/London')::date::text as date, 'filing' as kind,
             form_type || coalesce(' item ' || item, '') || coalesce(': ' || summary, '') as label, url
      from filings where instrument_id = ${id}
      union all
      select entry_date::text, 'journal', initcap(action) || ': ' || left(thesis, 140), null
      from journal where instrument_id = ${id}
    ) e
    order by date desc
    limit 50`;

  return {
    data: {
      instrument: {
        id,
        ticker: inst.ticker,
        brokerTicker: inst.broker_ticker,
        isin: inst.isin,
        name: inst.name,
        currency: inst.currency,
        sector: inst.sector,
        theme: inst.theme,
        isCore: inst.is_core,
      },
      position: position ?? null,
      range,
      heldSince,
      prices,
      positionHistory: [...positionHistory],
      events: [...events],
    },
    meta: buildMeta(p, now, buildVersion, prices.length === 0 && !position),
  };
}
