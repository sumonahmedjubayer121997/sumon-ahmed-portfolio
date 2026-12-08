import { assertFiniteArray } from './guards';
import { mean, sampleStdev } from './stats';

/**
 * Pure maths behind the charts. Display transforms only: no stored figure is computed here.
 */

/**
 * Orders instruments so that similar ones sit together: single-linkage agglomerative clustering on the
 * distance 1 - ρ. A correlation matrix in this order shows correlated groups as blocks; alphabetically, nothing
 * is visible. `rho(a, b)` returns the correlation of two ids, or null when it is unknown (treated as 0).
 */
export function clusterOrder<T>(ids: readonly T[], rho: (a: T, b: T) => number | null): T[] {
  let clusters: T[][] = ids.map((id) => [id]);
  const distance = (a: T, b: T) => 1 - (rho(a, b) ?? 0);
  while (clusters.length > 1) {
    let best = { i: 0, j: 1, d: Infinity };
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        let d = Infinity;
        for (const a of clusters[i]!) for (const b of clusters[j]!) d = Math.min(d, distance(a, b));
        if (d < best.d) best = { i, j, d };
      }
    }
    const merged = [...clusters[best.i]!, ...clusters[best.j]!];
    clusters = clusters.filter((_, k) => k !== best.i && k !== best.j);
    clusters.splice(best.i, 0, merged);
  }
  return clusters[0] ?? [];
}

/** Quantile by linear interpolation between closest ranks (the common "type 7" definition). */
export function quantile(sorted: readonly number[], q: number): number {
  assertFiniteArray(sorted, 'sorted');
  if (q < 0 || q > 1) throw new RangeError('q must be between 0 and 1');
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

export interface Histogram {
  binWidth: number;
  bins: { x0: number; x1: number; count: number }[];
}

/**
 * Histogram with the Freedman–Diaconis bin width, h = 2 · IQR · n^(-1/3), so the binning follows a rule rather
 * than whatever made the shape look right. Falls back to Scott's rule when the IQR is zero.
 */
export function freedmanDiaconis(values: readonly number[], maxBins = 80): Histogram {
  assertFiniteArray(values, 'values', 2);
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0]!;
  const max = sorted.at(-1)!;
  if (max === min) return { binWidth: 0, bins: [{ x0: min, x1: max, count: values.length }] };
  const iqr = quantile(sorted, 0.75) - quantile(sorted, 0.25);
  let h = iqr > 0 ? 2 * iqr * Math.cbrt(1 / values.length) : 3.49 * sampleStdev(values) * Math.cbrt(1 / values.length);
  if (!(h > 0)) h = (max - min) / 10;
  const count = Math.min(maxBins, Math.max(1, Math.ceil((max - min) / h)));
  const width = (max - min) / count;
  const bins = Array.from({ length: count }, (_, i) => ({ x0: min + i * width, x1: min + (i + 1) * width, count: 0 }));
  for (const v of values) bins[Math.min(count - 1, Math.floor((v - min) / width))]!.count++;
  return { binWidth: width, bins };
}

/** Normal probability density, for the reference curve over a return histogram. */
export function normalPdf(x: number, mu: number, sigma: number): number {
  if (!(sigma > 0)) throw new RangeError('sigma must be positive');
  const z = (x - mu) / sigma;
  return Math.exp(-0.5 * z * z) / (sigma * Math.sqrt(2 * Math.PI));
}

export function meanAndStdev(values: readonly number[]): { mu: number; sigma: number } {
  return { mu: mean(values), sigma: sampleStdev(values) };
}

/**
 * Largest-triangle-three-buckets downsampling, for drawing only: keeps the peaks and troughs that give a series
 * its shape while reducing the point count. Every statistic uses the full series, never this.
 */
export function lttb<P>(points: readonly P[], threshold: number, x: (p: P) => number, y: (p: P) => number): P[] {
  if (threshold >= points.length || threshold < 3) return [...points];
  const out: P[] = [points[0]!];
  const every = (points.length - 2) / (threshold - 2);
  let a = 0;
  for (let i = 0; i < threshold - 2; i++) {
    const start = Math.floor((i + 1) * every) + 1;
    const end = Math.min(points.length, Math.floor((i + 2) * every) + 1);
    let avgX = 0;
    let avgY = 0;
    for (let j = start; j < end; j++) {
      avgX += x(points[j]!);
      avgY += y(points[j]!);
    }
    const n = Math.max(1, end - start);
    avgX /= n;
    avgY /= n;
    const rangeStart = Math.floor(i * every) + 1;
    const rangeEnd = Math.floor((i + 1) * every) + 1;
    const ax = x(points[a]!);
    const ay = y(points[a]!);
    let maxArea = -1;
    let next = rangeStart;
    for (let j = rangeStart; j < rangeEnd; j++) {
      const area = Math.abs((ax - avgX) * (y(points[j]!) - ay) - (ax - x(points[j]!)) * (avgY - ay));
      if (area > maxArea) {
        maxArea = area;
        next = j;
      }
    }
    out.push(points[next]!);
    a = next;
  }
  out.push(points.at(-1)!);
  return out;
}
