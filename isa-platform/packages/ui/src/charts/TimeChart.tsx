import { Group } from '@visx/group';
import { scaleLinear, scaleTime } from '@visx/scale';
import { useMemo, type ReactNode } from 'react';
import { ChartAxisBottom, ChartAxisLeft, ChartGrid } from './axes';
import { ChartSvg } from './ChartFrame';
import { ChartTooltip } from './ChartTooltip';
import { useTimeInteraction } from './interaction';
import { marginFor } from './text';
import { tickFormatter } from './time';

export type LinearScale = ReturnType<typeof scaleLinear<number>>;
export type TimeScale = ReturnType<typeof scaleTime<number>>;

export interface TimeChartProps {
  width: number;
  height: number;
  /** Ascending UTC ms, one per point. */
  times: readonly number[];
  /** The y domain, already padded or anchored by the caller (bars and drawdowns at zero; prices padded). */
  yDomain: [number, number];
  formatY: (v: number) => string;
  label: string;
  /** Extra right margin for direct labels at the line ends. */
  rightMargin?: number;
  marks: (x: (t: number) => number, y: LinearScale) => ReactNode;
  /** Tooltip body for a point; the frame positions it. */
  tooltip?: (index: number) => ReactNode;
  /** The y value the crosshair dot sits on, for a point. */
  focusY?: (index: number) => number | null;
  describe: (index: number) => string;
  onSelect?: (index: number) => void;
}

const TOP = 12;
const BOTTOM = 26;

/**
 * The composed primitive for any chart on a time axis: measured margins, memoised scales, chrome, the shared
 * crosshair with its tooltip, keyboard navigation and a polite live region. Charts supply only their marks.
 */
export function TimeChart({
  width,
  height,
  times,
  yDomain,
  formatY,
  label,
  rightMargin = 12,
  marks,
  tooltip,
  focusY,
  describe,
  onSelect,
}: TimeChartProps) {
  const y = useMemo(
    () => scaleLinear<number>({ domain: yDomain, range: [height - TOP - BOTTOM, 0], nice: true }),
    [yDomain, height],
  );
  const left = useMemo(() => marginFor(y.ticks(5).map(formatY)), [y, formatY]);
  const innerW = Math.max(10, width - left - rightMargin);
  const x = useMemo(
    () => scaleTime<number>({ domain: [times[0] ?? 0, times.at(-1) ?? 1], range: [0, innerW] }),
    [times, innerW],
  );
  const span = (times.at(-1) ?? 0) - (times[0] ?? 0);
  const fmtX = useMemo(() => tickFormatter(span), [span]);
  const xOf = useMemo(() => (t: number) => x(t), [x]);
  const invert = useMemo(() => (px: number) => x.invert(px).getTime(), [x]);
  const { index, handlers, live } = useTimeInteraction({
    times,
    invert,
    marginLeft: left,
    describe,
    ...(onSelect ? { onSelect } : {}),
  });

  const innerH = height - TOP - BOTTOM;
  const markLayer = useMemo(() => marks(xOf, y), [marks, xOf, y]);
  const cx = index >= 0 ? x(times[index]!) : null;
  const fy = index >= 0 && focusY ? focusY(index) : null;

  return (
    <>
      <ChartSvg label={label} width={width} height={height} focusable {...handlers}>
        <Group left={left} top={TOP}>
          <ChartGrid scale={y} width={innerW} />
          {markLayer}
          {cx !== null && (
            <g pointerEvents="none">
              <line className="isa-chart__crosshair" x1={cx} x2={cx} y1={0} y2={innerH} />
              {fy !== null && <circle className="isa-chart__dot" cx={cx} cy={y(fy)} r={4} />}
            </g>
          )}
          <ChartAxisLeft scale={y} tickFormat={(v) => formatY(Number(v))} />
          <ChartAxisBottom
            scale={x}
            top={innerH}
            tickFormat={(v) => fmtX(v instanceof Date ? v.getTime() : Number(v))}
          />
          <rect width={innerW} height={innerH} fill="transparent" />
        </Group>
      </ChartSvg>
      {cx !== null && tooltip && (
        <ChartTooltip left={left + cx} top={TOP + (fy !== null ? y(fy) : 0)} containerWidth={width}>
          {tooltip(index)}
        </ChartTooltip>
      )}
      <span className="sr-only" aria-live="polite">
        {live}
      </span>
    </>
  );
}
