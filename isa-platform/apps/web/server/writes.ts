import {
  coolingUntil,
  earliestEffectiveDate,
  journalEntryInput,
  londonDate,
  policyInput,
  reconsiderInput,
  reviewDates,
  reviewInput,
  watchlistInput,
  type JournalEntryInput,
  type PolicyInput,
  type ReconsiderInput,
  type ReviewInput,
  type WatchlistInput,
} from '@isa/domain';
import type { Sql } from '@isa/db';
import type { z } from 'zod';
import { HttpError } from './http';

/**
 * Parses a JSON body against a schema. Requiring application/json is also a CSRF guard: a cross-site HTML form
 * cannot send it without a preflight, on top of the sameSite=strict session cookie.
 */
export async function readJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  if (!req.headers.get('content-type')?.includes('application/json')) {
    throw new HttpError('BAD_REQUEST', 'Send the body as JSON (content-type: application/json).');
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError('BAD_REQUEST', 'The body is not valid JSON.');
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0]!;
    throw new HttpError('BAD_REQUEST', `${first.path.join('.') || 'body'}: ${first.message}`);
  }
  return parsed.data;
}

export const schemas = { journalEntryInput, reconsiderInput, reviewInput, policyInput, watchlistInput };

async function instrumentId(sql: Sql, ticker: string): Promise<number> {
  const [row] = await sql<{ id: string }[]>`select id from instruments where ticker = ${ticker}`;
  if (!row) throw new HttpError('NOT_FOUND', `No instrument with ticker ${ticker}.`);
  return Number(row.id);
}

/** Records a decision. A sale at emotional state 4 or 5 starts its seven-day cooling period. */
export async function createJournalEntry(sql: Sql, e: JournalEntryInput, now: Date) {
  if (e.entryDate > londonDate(now))
    throw new HttpError('BAD_REQUEST', 'entryDate: a decision cannot be dated in the future.');
  const id = e.ticker ? await instrumentId(sql, e.ticker) : null;
  const reviews = reviewDates(e.entryDate);
  const [row] = await sql<{ id: string }[]>`
    insert into journal (entry_date, action, instrument_id, size_gbp, price, thesis, must_be_true, would_prove_wrong,
      premortem, intrinsic_value, mos, checklist_score, emotional_state, holding_period, review_6m, review_12m)
    values (${e.entryDate}, ${e.action}, ${id}, ${e.sizeGbp ?? null}, ${e.price ?? null}, ${e.thesis}, ${e.mustBeTrue},
      ${e.wouldProveWrong}, ${e.premortem ?? null}, ${e.intrinsicValue ?? null}, ${e.mos ?? null},
      ${e.checklistScore ?? null}, ${e.emotionalState}, ${e.holdingPeriod ?? null},
      ${e.review6m ?? reviews.review6m}, ${e.review12m ?? reviews.review12m})
    returning id`;
  return {
    id: Number(row!.id),
    coolingUntil: coolingUntil({ action: e.action, emotionalState: e.emotionalState, entryDate: e.entryDate }),
  };
}

async function loadEntry(sql: Sql, id: number) {
  const [row] = await sql<
    { action: string; emotional_state: number; entry_date: string; reconsidered_at: Date | null }[]
  >`
    select action, emotional_state, entry_date::text, reconsidered_at from journal where id = ${id}`;
  if (!row) throw new HttpError('NOT_FOUND', `No journal entry ${id}.`);
  return row;
}

/** The same questions, a week later, stored beside the original answers rather than over them. */
export async function reconsiderEntry(sql: Sql, id: number, r: ReconsiderInput, now: Date) {
  const entry = await loadEntry(sql, id);
  const until = coolingUntil({
    action: entry.action,
    emotionalState: entry.emotional_state,
    entryDate: entry.entry_date,
  });
  if (!until) throw new HttpError('BAD_REQUEST', 'Only a sale logged at emotional state 4 or 5 is reconsidered.');
  if (until > londonDate(now)) throw new HttpError('BAD_REQUEST', `The seven days are not over until ${until}.`);
  if (entry.reconsidered_at) throw new HttpError('BAD_REQUEST', 'This decision has already been reconsidered.');
  await sql`
    update journal set reconsidered_at = now(), reconsideration = ${sql.json(r)} where id = ${id}`;
  return { id };
}

/** Records a 6- or 12-month review. Outcomes accumulate, labelled, so the 12-month review keeps the 6-month one. */
export async function completeReview(sql: Sql, id: number, r: ReviewInput, now: Date) {
  await loadEntry(sql, id);
  const label = `${r.which === '6m' ? '6-month' : '12-month'} review, ${londonDate(now)}: ${r.outcome}`;
  const column = r.which === '6m' ? sql`review_6m_done_at` : sql`review_12m_done_at`;
  await sql`
    update journal set ${column} = now(),
      outcome = case when outcome is null then ${label} else outcome || E'\\n\\n' || ${label} end,
      thesis_or_luck = ${r.thesisOrLuck}
    where id = ${id}`;
  return { id };
}

/**
 * Proposes a new policy version. It cannot take effect for fourteen days (the database enforces it too), so a
 * limit raised to accommodate a breach becomes a two-week decision, not a thirty-second one.
 */
export async function proposePolicy(sql: Sql, p: PolicyInput, now: Date) {
  const earliest = earliestEffectiveDate(now.toISOString().slice(0, 10));
  if (p.effectiveFrom < earliest) {
    throw new HttpError(
      'BAD_REQUEST',
      `effectiveFrom: a policy change can take effect on ${earliest} at the earliest.`,
    );
  }
  const ids = await Promise.all(p.targets.map((t) => instrumentId(sql, t.ticker)));
  const id = await sql.begin(async (tx) => {
    const [row] = await tx<{ id: string }[]>`
      insert into policy_versions (proposed_at, effective_from, max_position_at_cost, max_position_after_growth,
        max_sector, max_satellites_total, max_satellite_count, min_position_gbp, rebalance_band, note)
      values (${now}, ${p.effectiveFrom}, ${p.maxPositionAtCost}, ${p.maxPositionAfterGrowth}, ${p.maxSector},
        ${p.maxSatellitesTotal}, ${p.maxSatelliteCount}, ${p.minPositionGbp}, ${p.rebalanceBand}, ${p.note ?? null})
      returning id`;
    for (const [i, t] of p.targets.entries()) {
      await tx`insert into targets (policy_version_id, instrument_id, target) values (${row!.id}, ${ids[i]!}, ${t.target})`;
    }
    return Number(row!.id);
  });
  return { id, effectiveFrom: p.effectiveFrom };
}

export async function upsertWatchlist(sql: Sql, ticker: string, w: WatchlistInput, now: Date) {
  const id = await instrumentId(sql, ticker);
  await sql`
    insert into watchlist (instrument_id, intrinsic_value, mos_target, thesis, last_reviewed)
    values (${id}, ${w.intrinsicValue}, ${w.mosTarget}, ${w.thesis ?? null}, ${londonDate(now)})
    on conflict (instrument_id) do update set
      intrinsic_value = excluded.intrinsic_value, mos_target = excluded.mos_target,
      thesis = excluded.thesis, last_reviewed = excluded.last_reviewed`;
  return { ticker };
}

export async function removeWatchlist(sql: Sql, ticker: string) {
  const id = await instrumentId(sql, ticker);
  const result = await sql`delete from watchlist where instrument_id = ${id}`;
  if (!result.count) throw new HttpError('NOT_FOUND', `${ticker} is not on the watchlist.`);
  return { ticker };
}
