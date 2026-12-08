import { LinePath } from '@visx/shape';
import { useCallback, useMemo } from 'react';
import type { DataState } from '../state';
import { ChartFrame } from './ChartFrame';
import { TimeChart } from './TimeChart';
import { formatDay, toTime } from './time';

export interface LinePoint {
  date: string;
  value: number;
}

/**
 * The simple line chart, built from the primitives (guide chapter 21's exercise): resize, the four states, hover,
 * keyboard, a generated description and a table view all come from TimeChart and ChartFrame, not from here.
 */
export function LineChart({
  state,
  height = 220,
  format,
  label,
}: {
  state: DataState<LinePoint[]>;
  height?: number;
  format: (v: number) => string;
  label: string;
}) {
  return (
    <ChartFrame
      state={state}
      height={height}
      table={(d) => (
        <table className="isa-table">
          <caption className="sr-only">{label}</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col" className="is-num">
                Value
              </th>
            </tr>
          </thead>
          <tbody>
            {[...d].reverse().map((p) => (
              <tr key={p.date}>
                <td>{formatDay(toTime(p.date))}</td>
                <td className="is-num">{format(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    >
      {(points, size) => <Plot points={points} format={format} label={label} {...size} />}
    </ChartFrame>
  );
}

function Plot({
  points,
  width,
  height,
  format,
  label,
}: {
  points: LinePoint[];
  width: number;
  height: number;
  format: (v: number) => string;
  label: string;
}) {
  const times = useMemo(() => points.map((p) => toTime(p.date)), [points]);
  const domain = useMemo<[number, number]>(() => {
    const vs = points.map((p) => p.value);
    return [Math.min(...vs), Math.max(...vs)];
  }, [points]);
  const first = points[0]!;
  const last = points.at(-1)!;
  const marks = useCallback(
    (x: (t: number) => number, y: (v: number) => number) => (
      <LinePath className="isa-chart__subject" data={points} x={(p) => x(toTime(p.date))} y={(p) => y(p.value)} />
    ),
    [points],
  );
  return (
    <TimeChart
      width={width}
      height={height}
      times={times}
      yDomain={domain}
      formatY={format}
      label={`${label}, from ${formatDay(toTime(first.date))} to ${formatDay(toTime(last.date))}: ${format(first.value)} to ${format(last.value)}.`}
      marks={marks}
      focusY={(i) => points[i]!.value}
      tooltip={(i) => (
        <>
          <span className="caption">{formatDay(times[i]!)}</span>
          <strong className="figure">{format(points[i]!.value)}</strong>
        </>
      )}
      describe={(i) => `${formatDay(times[i]!)}: ${format(points[i]!.value)}`}
    />
  );
}
