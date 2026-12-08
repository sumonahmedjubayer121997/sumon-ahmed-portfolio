import { tickStep } from 'd3-array';

let ctx: CanvasRenderingContext2D | null | undefined;

/**
 * Width of a label as drawn, so axis margins come from the widest tick label rather than a guess: a fixed margin
 * works until a value crosses into seven figures and its label is clipped. Falls back to an estimate where there
 * is no canvas (tests, server rendering).
 */
export function measureText(text: string, font = '500 11px "Inter Variable", Inter, sans-serif'): number {
  if (ctx === undefined) {
    try {
      ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
    } catch {
      ctx = null;
    }
  }
  if (ctx) {
    ctx.font = font;
    const w = ctx.measureText(text).width;
    if (w > 0) return w;
  }
  return text.length * 6.6;
}

/** Left margin for a set of tick labels: the widest, plus breathing room. */
export function marginFor(labels: readonly string[], pad = 12): number {
  return Math.ceil(Math.max(0, ...labels.map((l) => measureText(l)))) + pad;
}

/**
 * A percentage tick formatter with just enough decimals to tell neighbouring ticks apart: steps of 1% read "1%",
 * of 0.5% read "0.5%", of 0.05% read "0.05%". A fixed precision printed "−0%, −0%, −1%, −1%" on a shallow
 * drawdown (found at scale in step 50). Never prints "−0%".
 */
export function pctTickFormat(lo: number, hi: number, count = 5): (v: number) => string {
  const step = Math.abs(tickStep(Math.min(lo, hi), Math.max(lo, hi), count)) * 100;
  const decimals = step > 0 && Number.isFinite(step) ? Math.max(0, -Math.floor(Math.log10(step) + 1e-9)) : 0;
  return (v) => {
    const text = (v * 100).toFixed(decimals);
    return `${Number(text) === 0 ? (0).toFixed(decimals) : text}%`;
  };
}
