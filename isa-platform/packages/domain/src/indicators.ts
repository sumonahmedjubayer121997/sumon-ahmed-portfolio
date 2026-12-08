import { assertFiniteArray } from './guards';

/**
 * Simple moving average over a trailing window. The result is aligned with the input: positions before the
 * window is full are null (a gap), never a partial average that would draw a misleading line.
 */
export function sma(values: readonly number[], window: number): (number | null)[] {
  assertFiniteArray(values, 'values', 0);
  if (!Number.isInteger(window) || window < 1) throw new RangeError('window must be a positive integer');
  const out: (number | null)[] = [];
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i]!;
    if (i >= window) sum -= values[i - window]!;
    out.push(i >= window - 1 ? sum / window : null);
  }
  return out;
}
