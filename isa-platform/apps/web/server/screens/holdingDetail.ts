import { sma, type ApiResponse, type HoldingDetailData, type PriceRange } from '@isa/domain';
import type { Sql } from '@isa/db';
import { HttpError } from '../http';
import { buildMeta, loadProvenance } from '../meta';
import { loadHoldingRows } from './holdingRows';

const RANGE_DAYS: Record<PriceRange, number | null> = {
  '1M': 31,
  '3M': 92,
  '6M': 183,
  '1Y': 366,
  '5Y': 1827,
  MAX: null,
};

export function parseRange(value: string | null): PriceRange {
  if (value === null) return '1Y';
  if (value in RANGE_DAYS) return value as PriceRange;
  throw new HttpError('BAD_REQUEST', `range must be one of ${Object.keys(RANGE_DAYS).join(', ')}`);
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
  const days = RANGE_DAYS[range];
  const from = days === null || !all.length ? null : shiftDate(all.at(-1)!.date, -days);
  const prices = all
    .map((r, i) => ({
      date: r.date,
      close: r.close,
      closeGbp: r.close_gbp,
      sma50: sma50[i] ?? null,
      sma200: sma200[i] ?? null,
      source: r.source,
    }))
    .filter((r) => from === null || r.date >= from);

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
      prices,
      positionHistory: [...positionHistory],
      events: [...events],
    },
    meta: buildMeta(p, now, buildVersion, prices.length === 0 && !position),
  };
}

function shiftDate(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
