/** Display formatting for the screens. Fractions in, strings out; the decision on decimals is made once, here. */
const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dateTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/London',
});
const num2 = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "7 Dec 2026" from yyyy-mm-dd. */
export const fmtDate = (iso: string) => date.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));
/** "7 Dec, 16:37" in London time, from an ISO timestamp. */
export const fmtDateTime = (iso: string) => dateTime.format(new Date(iso));
/** 0.0714 → "7.14%". */
export const fmtPct = (f: number | null | undefined) => (f == null ? '—' : `${(f * 100).toFixed(2)}%`);
/** Signed percentage points for drift: +11.49 pp. Drift is not performance, so it is never coloured up or down. */
export const fmtPp = (f: number | null | undefined) =>
  f == null ? '—' : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(2)} pp`;
/** Signed percentage for a distance or a change in text: −3.20%. */
export const fmtSignedPct = (f: number | null | undefined) =>
  f == null ? '—' : `${f > 0 ? '+' : f < 0 ? '−' : ''}${Math.abs(f * 100).toFixed(2)}%`;
/** A price in its own currency, two decimals, with the currency code. GBX shows as pence. */
export const fmtPrice = (n: number | null | undefined, currency: string) =>
  n == null ? '—' : currency === 'GBX' ? `${num2.format(n)}p` : `${num2.format(n)} ${currency}`;
export const fmtNumber = (n: number | null | undefined, digits = 2) =>
  n == null ? '—' : n.toLocaleString('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
