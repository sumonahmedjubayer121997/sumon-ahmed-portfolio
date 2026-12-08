import type { Pct } from './brand';

/**
 * Display formatting. Percentages are decimal fractions everywhere in the system and become "7.1%" only
 * here, at the display edge.
 */
export function formatPct(p: Pct | number, digits = 1): string {
  return `${(p * 100).toFixed(digits)}%`;
}

const gbpFormatter = new Intl.NumberFormat('en-GB', {
  style: 'currency',
  currency: 'GBP',
  maximumFractionDigits: 0,
});

export function formatGbp(n: number): string {
  return gbpFormatter.format(n);
}
