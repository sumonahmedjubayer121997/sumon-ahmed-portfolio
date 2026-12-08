/** Dates arrive as yyyy-mm-dd strings; charts work in UTC milliseconds so no timezone can shift a day. */
export const toTime = (isoDate: string) => Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`);

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' });
const day = fmt({ day: 'numeric', month: 'short' });
const month = fmt({ month: 'short', year: '2-digit' });
const year = fmt({ year: 'numeric' });
const full = fmt({ day: 'numeric', month: 'short', year: 'numeric' });

/** Tick labels sized to the span: days for weeks, months for a year or two, years beyond. */
export function tickFormatter(spanMs: number): (t: number) => string {
  const days = spanMs / 86_400_000;
  if (days > 3 * 365) return (t) => year.format(t);
  if (days > 90) return (t) => month.format(t);
  return (t) => day.format(t);
}

export const formatDay = (t: number) => full.format(t);

/** Index of the point nearest to time t, by binary search over ascending times. */
export function nearestIndex(times: readonly number[], t: number): number {
  if (times.length === 0) return -1;
  let lo = 0;
  let hi = times.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! < t) lo = mid;
    else hi = mid;
  }
  return Math.abs(times[lo]! - t) <= Math.abs(times[hi]! - t) ? lo : hi;
}
