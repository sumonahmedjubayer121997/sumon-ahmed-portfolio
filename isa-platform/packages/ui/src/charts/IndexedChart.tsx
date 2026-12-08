import { LinePath } from '@visx/shape';
import { useCallback, useId, useMemo, useState, type MouseEvent } from 'react';
import { MAX_SERIES_PER_CHART } from '../series';
import { TimeChart, type LinearScale } from './TimeChart';
import { measureText } from './text';
import { formatDay, toTime } from './time';

export interface IndexedSeries {
  key: string;
  label: string;
  points: readonly { date: string; close: number }[];
}

/** Height reserved under the plot for the isolate buttons, inside the chart's fixed height. */
const ISOLATE_ROW = 56;

/** Pushes label positions apart so none sits within `gap` px of the previous one, keeping their order. */
export function spreadLabels(ys: readonly number[], gap = 13): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y);
  const out = [...ys];
  let prev = -Infinity;
  for (const o of order) {
    const y = Math.max(o.y, prev + gap);
    out[o.i] = y;
    prev = y;
  }
  return out;
}

/**
 * Instruments with different prices, compared by indexing each to 100 at the start of the visible range
 * (guide chapter 22), never with a second axis. At most four series, labelled at their right ends instead of a
 * legend. Clicking a label isolates that series, dimming the rest so the scale does not jump; shift-click adds to
 * the selection, and clicking the plot clears it.
 */
export function IndexedChart({
  series,
  width,
  height,
}: {
  series: readonly IndexedSeries[];
  width: number;
  height: number;
}) {
  if (series.length > MAX_SERIES_PER_CHART)
    throw new RangeError(`at most ${MAX_SERIES_PER_CHART} series; fold the rest into "Other"`);
  const [isolated, setIsolated] = useState<string[]>([]);
  const labelId = useId();
  const indexed = useMemo(
    () =>
      series.map((s) => {
        const base = s.points[0]?.close ?? 1;
        return { ...s, values: s.points.map((p) => ({ t: toTime(p.date), v: (p.close / base) * 100 })) };
      }),
    [series],
  );
  const times = useMemo(() => indexed[0]?.values.map((p) => p.t) ?? [], [indexed]);
  const domain = useMemo<[number, number]>(() => {
    const vs = indexed.flatMap((s) => s.values.map((p) => p.v));
    return [Math.min(...vs) * 0.98, Math.max(...vs) * 1.02];
  }, [indexed]);
  const right = Math.ceil(Math.max(40, ...series.map((s) => measureText(s.label)))) + 16;
  const toggle = useCallback((key: string, e: MouseEvent) => {
    e.stopPropagation();
    setIsolated((cur) =>
      e.shiftKey
        ? cur.includes(key)
          ? cur.filter((k) => k !== key)
          : [...cur, key]
        : cur.length === 1 && cur[0] === key
          ? []
          : [key],
    );
  }, []);
  const marks = useCallback(
    (x: (t: number) => number, y: LinearScale) => {
      const ends = spreadLabels(indexed.map((s) => y(s.values.at(-1)?.v ?? 100)));
      const xEnd = x(times.at(-1) ?? 0);
      return (
        <>
          <line className="isa-chart__ref" x1={0} x2={xEnd} y1={y(100)} y2={y(100)} />
          {indexed.map((s, i) => {
            const dim = isolated.length > 0 && !isolated.includes(s.key);
            return (
              <g key={s.key} className={`isa-chart__s${i + 1}${dim ? ' is-dim' : ''}`}>
                <LinePath className="isa-chart__series-line" data={s.values} x={(p) => x(p.t)} y={(p) => y(p.v)} />
                {/* A pointer shortcut only: the buttons below the chart are the keyboard and screen-reader route. */}
                <text
                  className="isa-chart__end-label"
                  x={xEnd + 6}
                  y={ends[i]}
                  dy="0.33em"
                  onClick={(e) => toggle(s.key, e)}
                >
                  {s.label}
                </text>
              </g>
            );
          })}
        </>
      );
    },
    [indexed, times, isolated, toggle],
  );
  if (times.length === 0) return null;
  const finals = indexed.map((s) => `${s.label} ${(s.values.at(-1)!.v - 100).toFixed(1)}%`).join(', ');
  return (
    <div onClick={() => setIsolated([])} className="isa-chart__isolate-wrap">
      <TimeChart
        width={width}
        height={height - ISOLATE_ROW}
        times={times}
        yDomain={domain}
        formatY={(v) => v.toFixed(0)}
        rightMargin={right}
        label={`Indexed to 100 on ${formatDay(times[0]!)}. Change to ${formatDay(times.at(-1)!)}: ${finals}.`}
        marks={marks}
        focusY={(i) => indexed[0]!.values[i]?.v ?? null}
        tooltip={(i) => (
          <>
            <span className="caption">{formatDay(times[i]!)}</span>
            {indexed.map((s) => (
              <span key={s.key} className="figure">
                {s.label} {s.values[i] ? s.values[i].v.toFixed(1) : '—'}
              </span>
            ))}
          </>
        )}
        describe={(i) =>
          `${formatDay(times[i]!)}: ${indexed.map((s) => `${s.label} ${s.values[i]?.v.toFixed(1) ?? 'no data'}`).join(', ')}`
        }
      />
      <div className="isa-chart__isolate" role="group" aria-labelledby={labelId}>
        <span id={labelId} className="caption">
          Highlight:
        </span>
        {indexed.map((s, i) => (
          <button
            key={s.key}
            type="button"
            className="isa-chip"
            aria-pressed={isolated.includes(s.key)}
            onClick={(e) => toggle(s.key, e)}
          >
            <span className={`isa-chart__swatch isa-chart__fill-${i + 1}`} aria-hidden="true" />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
