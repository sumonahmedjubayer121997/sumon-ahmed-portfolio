import type { Sql } from '@isa/db';
import { hoursBehindSchedule } from '@isa/domain';

/**
 * Notifications (guide chapter 32). The alerts table is the outbox: the compute job writes policy breaches to it,
 * the integrity check writes what it finds, and this module adds the two operational rules, then sends whatever is
 * unsent. The asymmetry: a run that succeeds never notifies; one failure is not news; two in a row is.
 *
 * Every alert must be actionable, and every action yours. A message whose only reasonable answer is "noted"
 * should not exist; review the rules after a month and delete the ones you never acted on.
 */
export const STALE_ALERT_HOURS = 12;
const MAX_PER_RUN = 10;

const TITLES: Record<string, string> = {
  collection_failing: 'Collection is failing',
  data_stale: 'Data is out of date',
  integrity: 'Integrity check',
};

/** Raises an operational alert once while its condition holds, and resolves it when the condition clears. */
async function raiseOrResolve(sql: Sql, rule: string, active: boolean, message: string, now: Date): Promise<boolean> {
  const key = `ops:${rule}`;
  if (!active) {
    await sql`update alerts set acknowledged_at = ${now} where breach_key = ${key} and acknowledged_at is null`;
    return false;
  }
  const [open] = await sql`select 1 from alerts where breach_key = ${key} and acknowledged_at is null limit 1`;
  if (open) return false;
  await sql`insert into alerts (fired_at, rule, breach_key, severity, message)
            values (${now}, ${rule}, ${key}, 'critical', ${message})`;
  return true;
}

/** Applies the two operational rules; returns the rules newly raised. */
export async function evaluateOperationalAlerts(sql: Sql, now: Date): Promise<string[]> {
  const [row] = await sql<{ failing: number; last_error: string | null; latest: Date | null }[]>`
    select
      (select count(*)::int from (
         select sum(case when status = 'ok' then 1 else 0 end) over (order by started_at desc) as oks
         from (select status, started_at from ingest_runs
               where kind = 'collect' and status <> 'running' order by started_at desc limit 50) recent
       ) r where r.oks = 0) as failing,
      (select error from ingest_runs where kind = 'collect' and status = 'failed'
       order by started_at desc limit 1) as last_error,
      (select max(captured_at) from position_snapshots) as latest`;
  const failing = row?.failing ?? 0;
  const raised: string[] = [];
  if (
    await raiseOrResolve(
      sql,
      'collection_failing',
      failing >= 2,
      `The last ${failing} collections failed (${(row?.last_error ?? 'no error recorded').slice(0, 200)}). ` +
        'Figures stop updating until it is fixed; a revoked or expired broker key is the usual cause.',
      now,
    )
  ) {
    raised.push('collection_failing');
  }
  const behind = row?.latest ? hoursBehindSchedule(row.latest, now) : 0;
  if (
    await raiseOrResolve(
      sql,
      'data_stale',
      behind >= STALE_ALERT_HOURS,
      `No new data for ${Math.floor(behind)} hours past schedule: the latest snapshot is from ` +
        `${row?.latest?.toISOString().slice(0, 16).replace('T', ' ')} UTC. Check that the Collect workflow is running.`,
      now,
    )
  ) {
    raised.push('data_stale');
  }
  return raised;
}

export type Sender = (text: string) => Promise<void>;

/**
 * Sends unsent alerts, oldest first, and stamps each once sent. Without a channel nothing is stamped, so the
 * alerts wait in the outbox. A backlog is capped: ten messages, then one that counts the rest.
 */
export async function sendPendingAlerts(
  sql: Sql,
  send: Sender | null,
  now: Date,
): Promise<{ sent: number; pending: number }> {
  const rows = await sql<{ id: string; rule: string; message: string }[]>`
    select id, rule, message from alerts where notified_at is null order by fired_at, id`;
  if (!send || rows.length === 0) return { sent: 0, pending: rows.length };
  let sent = 0;
  for (const r of rows.slice(0, MAX_PER_RUN)) {
    await send(`ISA · ${TITLES[r.rule] ?? 'Policy breach'}\n${r.message}`);
    await sql`update alerts set notified_at = ${now} where id = ${r.id}`;
    sent++;
  }
  const rest = rows.slice(MAX_PER_RUN);
  if (rest.length) {
    await send(`ISA · ${rest.length} more alert${rest.length === 1 ? '' : 's'}\nSee the dashboard for the rest.`);
    await sql`update alerts set notified_at = ${now} where id in ${sql(rest.map((r) => r.id))}`;
    sent++;
  }
  return { sent, pending: 0 };
}

/** Telegram's Bot API. The token is part of the URL, so no error message ever includes the URL. */
export function telegramSender(token: string, chatId: string, fetchImpl: typeof fetch = fetch): Sender {
  return async (text) => {
    const res = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
    });
    if (!res.ok) throw new Error(`Telegram refused the message (${res.status})`);
  };
}
