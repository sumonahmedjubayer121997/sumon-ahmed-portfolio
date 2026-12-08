import { Brush } from '@visx/brush';
import { Group } from '@visx/group';
import { scaleLinear, scaleTime } from '@visx/scale';
import { AreaClosed } from '@visx/shape';
import { useMemo } from 'react';
import { toTime } from './time';

/**
 * The context chart beneath a zoomable time series (guide chapter 26): the whole range in miniature, with the
 * brushed window on it, so zooming never loses the sense of where you are. Dragging selects a range; a click
 * resets to everything. The caller keeps the range in the URL and passes it back as `value`, so a shared link
 * opens with the same window drawn on the strip.
 */
export function RangeBrush({
  points,
  width,
  height = 48,
  onChange,
  marginLeft,
  value,
}: {
  points: readonly { date: string; value: number }[];
  width: number;
  height?: number;
  onChange: (range: { from: string; to: string } | null) => void;
  marginLeft: number;
  value?: { from: string; to: string } | null | undefined;
}) {
  const innerW = Math.max(10, width - marginLeft - 12);
  const x = useMemo(
    () => scaleTime<number>({ domain: [toTime(points[0]!.date), toTime(points.at(-1)!.date)], range: [0, innerW] }),
    [points, innerW],
  );
  const y = useMemo(() => {
    const vs = points.map((p) => p.value);
    return scaleLinear<number>({ domain: [Math.min(...vs), Math.max(...vs)], range: [height - 4, 4] });
  }, [points, height]);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const initial = value
    ? { start: { x: x(toTime(value.from)), y: 0 }, end: { x: x(toTime(value.to)), y: height } }
    : undefined;
  return (
    <svg
      width={width}
      height={height}
      className="isa-chart__context"
      role="img"
      aria-label="The whole range in miniature. Drag to zoom the chart above; click to reset."
    >
      <Group left={marginLeft}>
        <AreaClosed
          className="isa-chart__context-area"
          data={[...points]}
          x={(p) => x(toTime(p.date))}
          y={(p) => y(p.value)}
          yScale={y}
        />
        <Brush
          xScale={x}
          yScale={y}
          width={innerW}
          height={height}
          margin={{ left: marginLeft }}
          handleSize={8}
          {...(initial ? { initialBrushPosition: initial } : {})}
          resizeTriggerAreas={['left', 'right']}
          brushDirection="horizontal"
          selectedBoxStyle={{ fill: 'var(--accent-wash)', fillOpacity: 0.6, stroke: 'var(--focus)', strokeWidth: 1 }}
          onChange={(b) => {
            if (!b || b.x0 === undefined || b.x1 === undefined) return;
            const from = iso(new Date(b.x0));
            const to = iso(new Date(b.x1));
            if (from < to) onChange({ from, to });
          }}
          // A click is a drag of no width. Deciding at the end of the gesture, rather than with the library's
          // click timer, keeps a quick flick across the strip from counting as a reset.
          onBrushEnd={(b) => {
            if (!b || Math.abs(x(b.x1) - x(b.x0)) < 3) onChange(null);
          }}
          useWindowMoveEvents
        />
      </Group>
    </svg>
  );
}
