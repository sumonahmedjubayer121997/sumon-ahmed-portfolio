import { describe, expect, it } from 'vitest';
import { clusterOrder, freedmanDiaconis, lttb, normalPdf, quantile } from './charts';

describe('clusterOrder', () => {
  it('puts strongly correlated instruments next to each other', () => {
    // A and C move together, B and D move together; alphabetical order interleaves them.
    const pairs: Record<string, number> = { 'A|C': 0.9, 'B|D': 0.85, 'A|B': 0.1, 'A|D': 0.05, 'B|C': 0.1, 'C|D': 0.0 };
    const rho = (a: string, b: string) => pairs[[a, b].sort().join('|')] ?? null;
    const order = clusterOrder(['A', 'B', 'C', 'D'], rho);
    const adjacent = (p: string, q: string) => Math.abs(order.indexOf(p) - order.indexOf(q)) === 1;
    expect(adjacent('A', 'C')).toBe(true);
    expect(adjacent('B', 'D')).toBe(true);
    expect([...order].sort()).toEqual(['A', 'B', 'C', 'D']);
  });

  it('handles one instrument and none', () => {
    expect(clusterOrder(['A'], () => null)).toEqual(['A']);
    expect(clusterOrder([], () => null)).toEqual([]);
  });
});

describe('histogram', () => {
  it('uses the Freedman–Diaconis width and counts every value once', () => {
    const values = Array.from({ length: 1000 }, (_, i) => Math.sin(i) * 0.02);
    const h = freedmanDiaconis(values);
    expect(h.bins.reduce((s, b) => s + b.count, 0)).toBe(1000);
    const sorted = [...values].sort((a, b) => a - b);
    const iqr = quantile(sorted, 0.75) - quantile(sorted, 0.25);
    const fd = 2 * iqr * Math.cbrt(1 / 1000);
    expect(h.binWidth).toBeLessThanOrEqual(fd * 1.000001);
    expect(h.binWidth).toBeGreaterThan(fd * 0.8);
  });

  it('quantile interpolates between ranks', () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([1, 2, 3, 4], 0)).toBe(1);
  });

  it('normal density integrates to about one', () => {
    let s = 0;
    for (let x = -5; x <= 5; x += 0.01) s += normalPdf(x, 0, 1) * 0.01;
    expect(s).toBeCloseTo(1, 3);
  });
});

describe('lttb', () => {
  it('keeps the ends and the extremes while reducing the count', () => {
    const pts = Array.from({ length: 2500 }, (_, i) => ({ x: i, y: i === 1234 ? 1000 : Math.sin(i / 50) }));
    const out = lttb(
      pts,
      300,
      (p) => p.x,
      (p) => p.y,
    );
    expect(out).toHaveLength(300);
    expect(out[0]).toBe(pts[0]);
    expect(out.at(-1)).toBe(pts.at(-1));
    expect(out.some((p) => p.y === 1000)).toBe(true); // the spike survives
  });

  it('returns the input unchanged when it is already small', () => {
    const pts = [
      { x: 0, y: 1 },
      { x: 1, y: 2 },
    ];
    expect(
      lttb(
        pts,
        300,
        (p) => p.x,
        (p) => p.y,
      ),
    ).toEqual(pts);
  });
});
