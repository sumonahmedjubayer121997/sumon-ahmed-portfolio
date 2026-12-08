import { assertFiniteArray, assertSameLength } from './guards';

export function mean(values: readonly number[]): number {
  assertFiniteArray(values, 'values');
  return values.reduce((s, v) => s + v, 0) / values.length;
}

/** Sample standard deviation (n - 1 denominator). */
export function sampleStdev(values: readonly number[]): number {
  return Math.sqrt(sampleCovariance(values, values));
}

/** Sample covariance (n - 1 denominator). */
export function sampleCovariance(xs: readonly number[], ys: readonly number[]): number {
  assertSameLength(xs, ys, 'sampleCovariance');
  assertFiniteArray(xs, 'xs', 2);
  assertFiniteArray(ys, 'ys', 2);
  const mx = mean(xs);
  const my = mean(ys);
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += (xs[i]! - mx) * (ys[i]! - my);
  return s / (xs.length - 1);
}

/**
 * Pearson correlation. Throws when either series is constant, because the correlation of a series that
 * never moves is undefined, not zero.
 */
export function correlation(xs: readonly number[], ys: readonly number[]): number {
  const sx = sampleStdev(xs);
  const sy = sampleStdev(ys);
  if (sx === 0 || sy === 0) throw new RangeError('correlation is undefined for a constant series');
  // Clamp rounding error so the result honours the [-1, 1] invariant exactly.
  return Math.max(-1, Math.min(1, sampleCovariance(xs, ys) / (sx * sy)));
}
