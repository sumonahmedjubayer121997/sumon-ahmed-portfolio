import { lttb } from '@isa/domain';
import { AreaClosed, LinePath } from '@visx/shape';
import { useCallback, useMemo } from 'react';
import { pctTickFormat } from './text';
import { TimeChart, type LinearScale } from './TimeChart';
import { formatDay, toTime } from './time';

export interface DrawdownPoint {
  date: string;
  /** At or below zero: −0.21 is 21% below the running peak. */
  drawdown: number;
}

const pct1 = (v: number) => `${(Math.abs(v) * 100).toFixed(1)}%`;

/**
 * The most honest performance visual (guide chapter 22): the distance below the running peak. At zero you are at
 * a new high; the depth and width of each trough are the experience you actually had. Drawn down from zero, the
 * deepest fall annotated in place, no legend.
 */
export function UnderwaterChart({
  points,
  width,
  height,
  label,
}: {
  points: readonly DrawdownPoint[];
  width: number;
  height: number;
  label: string;
}) {
  const shown = useMemo(
    () =>
      points.length > width * 2
        ? lttb(
            points,
            Math.floor(width),
            (p) => toTime(p.date),
            (p) => p.drawdown,
          )
        : [...points],
    [points, width],
  );
  const times = useMemo(() => shown.map((p) => toTime(p.date)), [shown]);
  const trough = useMemo(
    () => points.reduce((m, p) => (p.drawdown < m.drawdown ? p : m), points[0] ?? { date: '', drawdown: 0 }),
    [points],
  );
  const domain = useMemo<[number, number]>(() => [Math.min(trough.drawdown * 1.1, -0.01), 0], [trough]);
  const formatY = useMemo(() => pctTickFormat(domain[0], domain[1]), [domain]);
  const marks = useCallback(
    (x: (t: number) => number, y: LinearScale) => {
      const tx = x(toTime(trough.date));
      const ty = y(trough.drawdown);
      // Beside the point, on the side with room, so the label never runs off the plot or into the axis.
      const right = tx > x(times.at(-1) ?? 0) / 2;
      return (
        <>
          <AreaClosed
            className="isa-chart__under"
            data={shown}
            x={(p) => x(toTime(p.date))}
            y={(p) => y(p.drawdown)}
            yScale={y}
            y0={() => y(0)}
          />
          <LinePath
            className="isa-chart__under-line"
            data={shown}
            x={(p) => x(toTime(p.date))}
            y={(p) => y(p.drawdown)}
          />
          <line className="isa-chart__zero" x1={0} x2={x(times.at(-1) ?? 0)} y1={y(0)} y2={y(0)} />
          {trough.drawdown < 0 && (
            <g className="isa-chart__note">
              <circle cx={tx} cy={ty} r={3} />
              <text x={right ? tx - 8 : tx + 8} y={ty + 4} textAnchor={right ? 'end' : 'start'}>
                Deepest: −{pct1(trough.drawdown)}
              </text>
            </g>
          )}
        </>
      );
    },
    [shown, trough, times],
  );
  if (shown.length === 0) return null;
  const now = shown.at(-1)!.drawdown;
  const recovery = trough.drawdown < 0 ? 1 / (1 + trough.drawdown) - 1 : 0;
  return (
    <TimeChart
      width={width}
      height={height}
      times={times}
      yDomain={domain}
      formatY={formatY}
      label={`${label}: the deepest fall below a previous peak was ${pct1(trough.drawdown)}, on ${formatDay(toTime(trough.date))}, needing a ${pct1(recovery)} gain to recover. Now ${now === 0 ? 'at a new high' : `${pct1(now)} below the peak`}.`}
      marks={marks}
      focusY={(i) => shown[i]!.drawdown}
      tooltip={(i) => (
        <>
          <span className="caption">{formatDay(times[i]!)}</span>
          <strong className="figure">{shown[i]!.drawdown === 0 ? 'At a peak' : `−${pct1(shown[i]!.drawdown)}`}</strong>
          <span className="caption">below the running peak</span>
        </>
      )}
      describe={(i) =>
        `${formatDay(times[i]!)}: ${shown[i]!.drawdown === 0 ? 'at a peak' : `${pct1(shown[i]!.drawdown)} below the peak`}`
      }
    />
  );
}
