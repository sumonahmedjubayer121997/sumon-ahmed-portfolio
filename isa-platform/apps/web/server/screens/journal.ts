import { coolingUntil, londonDate, type ApiResponse, type JournalData, type JournalEntryView } from '@isa/domain';
import type { Sql } from '@isa/db';
import { buildMeta, loadProvenance } from '../meta';

/** How far ahead a review counts as due. */
const REVIEW_HORIZON_DAYS = 7;

/** "What did I decide, and is a review due?" */
export async function getJournal(sql: Sql, now: Date, buildVersion: string): Promise<ApiResponse<JournalData>> {
  const rows = await sql<
    {
      id: string;
      entry_date: string;
      action: JournalEntryView['action'];
      instrument_id: string | null;
      ticker: string | null;
      size_gbp: number | null;
      price: number | null;
      thesis: string;
      must_be_true: string;
      would_prove_wrong: string;
      premortem: string | null;
      intrinsic_value: number | null;
      mos: number | null;
      checklist_score: number | null;
      emotional_state: number;
      holding_period: string | null;
      review_6m: string | null;
      review_12m: string | null;
      outcome: string | null;
      thesis_or_luck: string | null;
      reconsidered_at: Date | null;
      reconsideration: JournalEntryView['reconsideration'];
      review_6m_done_at: Date | null;
      review_12m_done_at: Date | null;
    }[]
  >`
    select j.id, j.entry_date::text, j.action, j.instrument_id, i.ticker, j.size_gbp::float8, j.price::float8,
           j.thesis, j.must_be_true, j.would_prove_wrong, j.premortem, j.intrinsic_value::float8, j.mos::float8,
           j.checklist_score, j.emotional_state, j.holding_period, j.review_6m::text, j.review_12m::text,
           j.outcome, j.thesis_or_luck, j.reconsidered_at, j.reconsideration,
           j.review_6m_done_at, j.review_12m_done_at
    from journal j left join instruments i on i.id = j.instrument_id
    order by j.entry_date desc, j.id desc`;

  const entries: JournalEntryView[] = rows.map((r) => ({
    id: Number(r.id),
    entryDate: r.entry_date,
    action: r.action,
    instrumentId: r.instrument_id === null ? null : Number(r.instrument_id),
    ticker: r.ticker,
    sizeGbp: r.size_gbp,
    price: r.price,
    thesis: r.thesis,
    mustBeTrue: r.must_be_true,
    wouldProveWrong: r.would_prove_wrong,
    premortem: r.premortem,
    intrinsicValue: r.intrinsic_value,
    mosPct: r.mos,
    checklistScore: r.checklist_score,
    emotionalState: r.emotional_state,
    holdingPeriod: r.holding_period,
    review6m: r.review_6m,
    review12m: r.review_12m,
    outcome: r.outcome,
    thesisOrLuck: r.thesis_or_luck,
    coolingUntil: coolingUntil({ action: r.action, emotionalState: r.emotional_state, entryDate: r.entry_date }),
    reconsideredAt: r.reconsidered_at?.toISOString() ?? null,
    reconsideration: r.reconsideration,
    review6mDoneAt: r.review_6m_done_at?.toISOString() ?? null,
    review12mDoneAt: r.review_12m_done_at?.toISOString() ?? null,
  }));

  const horizon = new Date(`${londonDate(now)}T00:00:00Z`);
  horizon.setUTCDate(horizon.getUTCDate() + REVIEW_HORIZON_DAYS);
  const cutoff = horizon.toISOString().slice(0, 10);
  // A review stays due, even when overdue, until it is recorded; recording the 6-month one leaves the 12-month.
  const reviewsDue = entries
    .flatMap((e) => [
      ...(e.review6m && !e.review6mDoneAt && e.review6m <= cutoff
        ? [{ entryId: e.id, ticker: e.ticker, due: e.review6m, which: '6m' as const }]
        : []),
      ...(e.review12m && !e.review12mDoneAt && e.review12m <= cutoff
        ? [{ entryId: e.id, ticker: e.ticker, due: e.review12m, which: '12m' as const }]
        : []),
    ])
    .sort((a, b) => a.due.localeCompare(b.due));

  // Sales held for seven days whose questions have not yet been answered again.
  const today = londonDate(now);
  const reconsiderDue = entries
    .filter((e) => e.coolingUntil !== null && e.coolingUntil <= today && e.reconsideredAt === null)
    .map((e) => ({ entryId: e.id, ticker: e.ticker, since: e.coolingUntil! }));

  // The journal is written by hand, not collected, so it is never stale; it is empty until the first entry.
  const meta = buildMeta(await loadProvenance(sql), now, buildVersion, entries.length === 0);
  return {
    data: { entries, reviewsDue, reconsiderDue },
    meta: {
      ...meta,
      stale: false,
      notice: entries.length ? null : { code: 'NO_DATA', message: 'No journal entries yet.' },
    },
  };
}
