/** Illustrative figures for stories only. Invented, like every portfolio figure in the guide. */
export function walk(seed: number, n = 30, drift = 0.002): number[] {
  let x = 100;
  let s = seed;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    s = (s * 9301 + 49297) % 233280;
    x *= 1 + drift + (s / 233280 - 0.5) * 0.03;
    out.push(Math.round(x * 100) / 100);
  }
  return out;
}

export const holdings = [
  { ticker: 'VWRL', name: 'Global All-Cap Index', value: 64_210.4, change: 0.0124, prices: walk(3, 30, 0.002) },
  { ticker: 'MSFT', name: 'Microsoft', value: 9_812.55, change: -0.0087, prices: walk(11, 30, -0.003) },
  { ticker: 'ASML', name: 'ASML Holding', value: 7_904.1, change: 0.0311, prices: walk(23, 30, 0.004) },
  { ticker: 'ULVR', name: 'Unilever', value: 5_120.0, change: 0, prices: walk(5, 30, 0) },
];

/** Weekday dates ending on 2026-12-07, oldest first. */
export function weekdayDates(n: number): string[] {
  const out: string[] = [];
  const d = new Date('2026-12-07T00:00:00Z');
  while (out.length < n) {
    if (d.getUTCDay() % 6 !== 0) out.unshift(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out;
}

/** A price series with its 50- and 200-day averages, from a seeded walk. */
export function priceSeries(seed: number, n = 400, drift = 0.0004) {
  const dates = weekdayDates(n);
  const closes = walk(seed, n, drift).map((v, i) => v * (1 + 0.15 * Math.sin(i / 60)));
  const avg = (i: number, w: number) =>
    i + 1 >= w ? closes.slice(i + 1 - w, i + 1).reduce((a, b) => a + b, 0) / w : null;
  return dates.map((date, i) => ({ date, close: closes[i]!, sma50: avg(i, 50), sma200: avg(i, 200) }));
}

export function underwater(points: { date: string; close: number }[]) {
  let peak = -Infinity;
  return points.map((p) => {
    peak = Math.max(peak, p.close);
    return { date: p.date, drawdown: p.close / peak - 1 };
  });
}
