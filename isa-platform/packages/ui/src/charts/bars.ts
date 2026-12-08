/**
 * A horizontal bar rounded at its data end only (guide chapter 23). The baseline end stays square: it is what
 * makes the length readable, and a bar rounded at both ends floats free of its axis.
 */
export function barPath(x0: number, x1: number, y: number, h: number, r = 4): string {
  const w = Math.abs(x1 - x0);
  if (w < 0.5) return '';
  const rr = Math.max(0, Math.min(r, w, h / 2));
  const dir = x1 >= x0 ? 1 : -1;
  const end = x0 + dir * w;
  const pre = x0 + dir * (w - rr);
  const sweep = dir === 1 ? 1 : 0;
  return `M${x0},${y}H${pre}A${rr},${rr} 0 0 ${sweep} ${end},${y + rr}V${y + h - rr}A${rr},${rr} 0 0 ${sweep} ${pre},${y + h}H${x0}Z`;
}
