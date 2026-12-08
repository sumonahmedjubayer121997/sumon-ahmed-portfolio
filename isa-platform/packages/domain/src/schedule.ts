/**
 * The collection schedule, in one place. The cron line in .github/workflows/collect.yml must match it
 * (a test checks), because the API uses it to decide whether data is stale.
 *
 * Weekdays at 07:37, 10:37, 13:37, 16:37, 19:37 and 22:37 UTC. Minute 37 rather than 0 because scheduled
 * jobs on shared runners queue behind everyone else's on-the-hour schedules.
 */
export const COLLECTION_SCHEDULE = {
  cron: '37 7-22/3 * * 1-5',
  minute: 37,
  hoursUtc: [7, 10, 13, 16, 19, 22],
  weekdaysUtc: [1, 2, 3, 4, 5],
} as const;

/** How late a scheduled run may finish before its absence counts as stale data. Runners queue; two hours is generous. */
export const STALENESS_GRACE_MINUTES = 120;

/** The most recent scheduled run time at or before `at`. */
export function lastScheduledRun(at: Date): Date {
  const t = new Date(at);
  t.setUTCSeconds(0, 0);
  // Step back an hour at a time; at most eight days covers any weekend.
  for (let i = 0; i < 24 * 8; i++) {
    const slot = new Date(
      Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), COLLECTION_SCHEDULE.minute),
    );
    if (
      slot.getTime() <= at.getTime() &&
      (COLLECTION_SCHEDULE.weekdaysUtc as readonly number[]).includes(slot.getUTCDay()) &&
      (COLLECTION_SCHEDULE.hoursUtc as readonly number[]).includes(slot.getUTCHours())
    ) {
      return slot;
    }
    t.setUTCHours(t.getUTCHours() - 1);
  }
  throw new Error('no scheduled run found in the last eight days; check COLLECTION_SCHEDULE');
}

/**
 * Whether data captured at `asOf` is stale at `now`: a scheduled run that should have finished by now
 * (allowing the grace period) started after `asOf`, so its data is missing.
 */
export function isStale(asOf: Date, now: Date, graceMinutes = STALENESS_GRACE_MINUTES): boolean {
  const expected = lastScheduledRun(new Date(now.getTime() - graceMinutes * 60_000));
  return asOf.getTime() < expected.getTime();
}

/** The first scheduled run strictly after `after`: the run whose data `after` cannot contain. */
export function nextScheduledRun(after: Date): Date {
  const t = new Date(after);
  t.setUTCMinutes(0, 0, 0);
  for (let i = 0; i < 24 * 8 + 1; i++) {
    const slot = new Date(
      Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), COLLECTION_SCHEDULE.minute),
    );
    if (
      slot.getTime() > after.getTime() &&
      (COLLECTION_SCHEDULE.weekdaysUtc as readonly number[]).includes(slot.getUTCDay()) &&
      (COLLECTION_SCHEDULE.hoursUtc as readonly number[]).includes(slot.getUTCHours())
    ) {
      return slot;
    }
    t.setUTCHours(t.getUTCHours() + 1);
  }
  throw new Error('no scheduled run found in the next eight days; check COLLECTION_SCHEDULE');
}

/**
 * How many hours the data is behind schedule: the time since the first scheduled run it does not reflect, or 0.
 * A weekend is not lateness: data from Friday's last run is 0 hours behind until Monday's first run is due.
 */
export function hoursBehindSchedule(asOf: Date, now: Date): number {
  const missed = nextScheduledRun(asOf);
  return Math.max(0, (now.getTime() - missed.getTime()) / 3_600_000);
}
