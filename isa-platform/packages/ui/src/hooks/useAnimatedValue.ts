import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from './useReducedMotion';

/** The one easing curve, cubic-bezier(0.2, 0, 0, 1), as a function of t in [0, 1]. */
export function ease(t: number): number {
  // Solve the bezier's x(s) = t by bisection, then return y(s). Accurate to well under a pixel.
  const x = (s: number) => 3 * (1 - s) * (1 - s) * s * 0.2 + s * s * s; // x1 = 0.2, x2 = 0
  const y = (s: number) => 3 * (1 - s) * s * s * 1 + s * s * s; // y1 = 0, y2 = 1
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (x(mid) < t) lo = mid;
    else hi = mid;
  }
  return y((lo + hi) / 2);
}

/**
 * Interpolates a number from its previous value to a new one. Animates only when the value actually differs
 * (an unchanged refresh must not move), and never under prefers-reduced-motion. A value, not a style: the
 * intermediate numbers are real, so a label can show them.
 */
export function useAnimatedValue(target: number, durationMs = 400): number {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    if (target === from.current) return;
    if (reduced || typeof requestAnimationFrame === 'undefined') {
      from.current = target;
      setValue(target);
      return;
    }
    const start = from.current;
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / durationMs);
      setValue(start + (target - start) * ease(t));
      if (t < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      from.current = target;
    };
  }, [target, durationMs, reduced]);

  return value;
}
