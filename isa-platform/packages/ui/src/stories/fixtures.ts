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
