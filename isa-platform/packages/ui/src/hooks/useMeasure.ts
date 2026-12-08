import { useLayoutEffect, useRef, useState } from 'react';

/**
 * The element's size, kept current with a ResizeObserver. Charts size from their container, never from the
 * viewport, so they work in a sidebar, a modal or a two-column layout alike. Updates are collapsed to one per
 * animation frame: without that, a resize that changes layout loops ("ResizeObserver loop"), and dragging a
 * window would re-render every chart dozens of times a second.
 */
export function useMeasure<T extends Element>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = (width: number, height: number) =>
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    const rect = el.getBoundingClientRect();
    update(rect.width, rect.height);
    if (typeof ResizeObserver === 'undefined') return;
    let frame = 0;
    const ro = new ResizeObserver(([entry]) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (entry) update(entry.contentRect.width, entry.contentRect.height);
      });
    });
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, []);
  return [ref, size] as const;
}
