/**
 * Display conventions, decided once: percentages to two places, currency to zero places in summaries and two
 * in detail. Figures are never broken across lines; in narrow places they shorten (£56.9K) and the exact value
 * goes in a tooltip. Inputs are decimal fractions for percentages, as everywhere in the system.
 */
const gbp0 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const gbp2 = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const formatGbpSummary = (n: number) => gbp0.format(n);
export const formatGbpDetail = (n: number) => gbp2.format(n);

/** £56.9K, £1.24M: for narrow cards. */
export function formatGbpCompact(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? '−' : '';
  if (abs >= 1_000_000) return `${sign}£${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}£${(abs / 1_000).toFixed(1)}K`;
  return `${sign}${gbp0.format(abs)}`;
}

/** 0.0714 → "7.14%". The magnitude only; signs and direction are the pill's job. */
export const formatPctAbs = (fraction: number) => `${(Math.abs(fraction) * 100).toFixed(2)}%`;
