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
