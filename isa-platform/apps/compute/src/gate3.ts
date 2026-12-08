import type { Sql } from '@isa/db';
import { COLLECTION_SCHEDULE, hoursBehindSchedule, STALENESS_GRACE_MINUTES } from '@isa/domain';
import { STALE_ALERT_HOURS } from './notify';

/**
 * Gate 3 (guide chapters 2 and 32): after a month untouched, prove from the data alone that the system ran the
 * whole time. Not "I didn't notice it stop": every scheduled collection slot is checked against the run log and
 * the snapshots it should have produced, and the longest time the data was behind schedule is measured.
 *
 * Passes when every weekday has a successful collection and a snapshot, and the data was never twelve hours or
 * more behind schedule (the threshold at which an alert would have been sent). Individual missed slots are listed
 * but do not fail the gate on their own: one bad API minute that the retry covered is the system working.
 */
export interface Gate3Report {
  from: string;
  to: string;
  slots: number;
  slotsCollected: number;
  missedSlots: string[];
  weekdays: number;
  weekdaysWithoutData: string[];
  maxHoursBehind: number;
  failedRuns: number;
  computeFailures: number;
  alertsByRule: Record<string, number>;
  passed: boolean;
}

const SLOT_WINDOW_MS = 3 * 3_600_000; // until the next slot

/** Every scheduled slot in [from, to). */
export function scheduledSlots(from: Date, to: Date): Date[] {
  const slots: Date[] = [];
  const day = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  for (; day < to; day.setUTCDate(day.getUTCDate() + 1)) {
    if (!(COLLECTION_SCHEDULE.weekdaysUtc as readonly number[]).includes(day.getUTCDay())) continue;
    for (const h of COLLECTION_SCHEDULE.hoursUtc) {
      const slot = new Date(day.getTime() + h * 3_600_000 + COLLECTION_SCHEDULE.minute * 60_000);
      if (slot >= from && slot.getTime() + STALENESS_GRACE_MINUTES * 60_000 <= to.getTime()) slots.push(slot);
    }
  }
  return slots;
}

export async function gate3Report(sql: Sql, to: Date, days = 30): Promise<Gate3Report> {
  const from = new Date(to.getTime() - days * 86_400_000);
  const runs = await sql<{ kind: string; status: string; started_at: Date }[]>`
    select kind, status, started_at from ingest_runs
    where started_at >= ${new Date(from.getTime() - SLOT_WINDOW_MS)} and started_at < ${to}
      and kind in ('collect', 'compute')`;
  const snaps = (
    await sql<{ at: Date }[]>`
      select distinct captured_at as at from position_snapshots
      where captured_at >= ${new Date(from.getTime() - 4 * 86_400_000)} and captured_at < ${to}
      order by 1`
  ).map((r) => r.at);
  const okCollects = runs.filter((r) => r.kind === 'collect' && r.status === 'ok').map((r) => r.started_at.getTime());

  const slots = scheduledSlots(from, to);
  const missedSlots: string[] = [];
  for (const slot of slots) {
    const t = slot.getTime();
    const ran = okCollects.some((s) => s >= t - 5 * 60_000 && s < t + SLOT_WINDOW_MS);
    const snapped = snaps.some((s) => s.getTime() >= t - 5 * 60_000 && s.getTime() < t + SLOT_WINDOW_MS);
    if (!ran || !snapped) missedSlots.push(slot.toISOString().slice(0, 16).replace('T', ' '));
  }

  const weekdays = [...new Set(slots.map((s) => s.toISOString().slice(0, 10)))];
  const weekdaysWithoutData = weekdays.filter(
    (d) =>
      !snaps.some((s) => s.toISOString().slice(0, 10) === d) ||
      !okCollects.some((s) => new Date(s).toISOString().slice(0, 10) === d),
  );

  // The longest the data was behind schedule: between consecutive snapshots, and from the last one to the end.
  let maxHoursBehind = 0;
  const points = [...snaps.filter((s) => s < to), to];
  for (let i = 1; i < points.length; i++) {
    if (points[i]! <= from) continue;
    maxHoursBehind = Math.max(maxHoursBehind, hoursBehindSchedule(points[i - 1]!, points[i]!));
  }
  if (snaps.length === 0) maxHoursBehind = days * 24;

  const alerts = await sql<{ rule: string; n: number }[]>`
    select rule, count(*)::int as n from alerts where fired_at >= ${from} and fired_at < ${to} group by rule`;
  const inWindow = runs.filter((r) => r.started_at >= from);
  const report: Gate3Report = {
    from: from.toISOString(),
    to: to.toISOString(),
    slots: slots.length,
    slotsCollected: slots.length - missedSlots.length,
    missedSlots,
    weekdays: weekdays.length,
    weekdaysWithoutData,
    maxHoursBehind: Math.round(maxHoursBehind * 10) / 10,
    failedRuns: inWindow.filter((r) => r.kind === 'collect' && r.status === 'failed').length,
    computeFailures: inWindow.filter((r) => r.kind === 'compute' && r.status === 'failed').length,
    alertsByRule: Object.fromEntries(alerts.map((a) => [a.rule, a.n])),
    passed: false,
  };
  report.passed = weekdays.length > 0 && weekdaysWithoutData.length === 0 && maxHoursBehind < STALE_ALERT_HOURS;
  return report;
}

export function formatGate3(r: Gate3Report): string {
  const pct = r.slots ? ((r.slotsCollected / r.slots) * 100).toFixed(1) : '0.0';
  const lines = [
    `Gate 3: ${r.passed ? 'PASSED' : 'NOT PASSED'}, from ${r.from.slice(0, 10)} to ${r.to.slice(0, 10)}.`,
    `  Scheduled collections: ${r.slotsCollected} of ${r.slots} produced a snapshot (${pct}%).`,
    `  Weekdays with data: ${r.weekdays - r.weekdaysWithoutData.length} of ${r.weekdays}` +
      (r.weekdaysWithoutData.length ? ` (missing: ${r.weekdaysWithoutData.join(', ')})` : '') +
      '.',
    `  Longest behind schedule: ${r.maxHoursBehind} hours (an alert fires at ${STALE_ALERT_HOURS}).`,
    `  Failed collections: ${r.failedRuns}; failed computations: ${r.computeFailures}.`,
    `  Alerts: ${
      Object.entries(r.alertsByRule)
        .map(([k, v]) => `${k} ${v}`)
        .join(', ') || 'none'
    }.`,
  ];
  if (r.missedSlots.length) {
    lines.push(
      `  Missed slots (${r.missedSlots.length}): ${r.missedSlots.slice(0, 12).join('; ')}${r.missedSlots.length > 12 ? '; …' : ''}`,
    );
  }
  return lines.join('\n');
}
