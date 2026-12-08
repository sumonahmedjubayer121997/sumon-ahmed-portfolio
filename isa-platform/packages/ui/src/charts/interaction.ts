import { localPoint } from '@visx/event';
import { useCallback, useMemo, type KeyboardEvent, type PointerEvent } from 'react';
import { useCrosshair } from './crosshair';
import { nearestIndex } from './time';

/**
 * Pointer and keyboard behaviour for a chart on a time axis, written once (guide chapter 26):
 *   pointer anywhere over the plot → nearest point (the hit target is the whole plot, never a 2px line)
 *   Tab focuses the chart; ← → move one point; Home / End jump; Escape clears; Enter selects.
 * The current point is shared through the crosshair context and announced through `live` for screen readers.
 */
export function useTimeInteraction({
  times,
  invert,
  marginLeft,
  describe,
  onSelect,
}: {
  times: readonly number[];
  /** Pixel x within the plot → time. */
  invert: (px: number) => number;
  marginLeft: number;
  /** A sentence for the screen reader about the point at an index. */
  describe: (index: number) => string;
  onSelect?: (index: number) => void;
}) {
  const { time, setTime } = useCrosshair();
  const index = useMemo(() => (time === null ? -1 : nearestIndex(times, time)), [time, times]);

  const onPointerMove = useCallback(
    (e: PointerEvent<SVGSVGElement>) => {
      const p = localPoint(e);
      if (!p || times.length === 0) return;
      setTime(times[nearestIndex(times, invert(p.x - marginLeft))]!);
    },
    [times, invert, marginLeft, setTime],
  );
  const onPointerLeave = useCallback(() => setTime(null), [setTime]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<SVGSVGElement>) => {
      if (times.length === 0) return;
      const last = times.length - 1;
      const at = index < 0 ? last : index;
      const go = (i: number) => {
        e.preventDefault();
        setTime(times[Math.max(0, Math.min(last, i))]!);
      };
      if (e.key === 'ArrowLeft') go(at - 1);
      else if (e.key === 'ArrowRight') go(index < 0 ? last : at + 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(last);
      else if (e.key === 'Escape') setTime(null);
      else if (e.key === 'Enter' && index >= 0 && onSelect) onSelect(index);
    },
    [times, index, setTime, onSelect],
  );

  return {
    index,
    handlers: { onPointerMove, onPointerLeave, onKeyDown, onBlur: onPointerLeave },
    live: index >= 0 ? describe(index) : '',
  };
}
