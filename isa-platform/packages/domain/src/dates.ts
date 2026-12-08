const london = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar date in London (yyyy-mm-dd) at an instant. Times are stored UTC; dates are London dates. */
export function londonDate(d: Date): string {
  return london.format(d);
}
