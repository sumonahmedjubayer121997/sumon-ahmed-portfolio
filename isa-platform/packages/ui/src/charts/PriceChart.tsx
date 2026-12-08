import { lttb } from '@isa/domain';
import { AreaClosed, LinePath } from '@visx/shape';
import { useCallback, useMemo } from 'react';
import { TimeChart, type LinearScale } from './TimeChart';
import { formatDay, toTime } from './time';

export interface PricePoint {
  date: string;
  close: number;
  sma50: number | null;
  sma200: number | null;
}

/**
 * The most-viewed chart (guide chapter 22). The price is the subject, drawn in ink; the moving averages are
 * reference, in series colours. The y axis is padded 2% around the data rather than starting at zero, because a
 * line encodes change by slope and a zero baseline would flatten every movement. A time scale keeps market
 * closures as honest gaps in spacing. Downsampled for drawing only; nothing is computed from the reduced series.
 */
export function PriceChart({
  points,
  width,
  height,
  format,
  name,
}: {
  points: readonly PricePoint[];
  width: number;
  height: number;
  format: (v: number) => string;
  name: string;
}) {
  const shown = useMemo(
    () =>
      points.length > width * 2
        ? lttb(
            points,
            Math.floor(width),
            (p) => toTime(p.date),
            (p) => p.close,
          )
        : [...points],
    [points, width],
  );
  const times = useMemo(() => shown.map((p) => toTime(p.date)), [shown]);
  const domain = useMemo<[number, number]>(() => {
    const vs = shown.flatMap((p) => [p.close, p.sma50, p.sma200]).filter((v): v is number => v !== null);
    return [Math.min(...vs) * 0.98, Math.max(...vs) * 1.02];
  }, [shown]);
  const marks = useCallback(
    (x: (t: number) => number, y: LinearScale) => {
      const t = (p: PricePoint) => x(toTime(p.date));
      return (
        <>
          <AreaClosed className="isa-chart__area" data={shown} x={t} y={(p) => y(p.close)} yScale={y} />
          <LinePath
            className="isa-chart__sma200"
            data={shown}
            defined={(p) => p.sma200 !== null}
            x={t}
            y={(p) => y(p.sma200 ?? 0)}
          />
          <LinePath
            className="isa-chart__sma50"
            data={shown}
            defined={(p) => p.sma50 !== null}
            x={t}
            y={(p) => y(p.sma50 ?? 0)}
          />
          <LinePath className="isa-chart__subject" data={shown} x={t} y={(p) => y(p.close)} />
        </>
      );
    },
    [shown],
  );
  const first = shown[0];
  const last = shown.at(-1);
  if (!first || !last) return null;
  const change = last.close / first.close - 1;
  const label =
    `${name} closing price from ${formatDay(toTime(first.date))} to ${formatDay(toTime(last.date))}: ` +
    `${format(first.close)} to ${format(last.close)}, ${change >= 0 ? 'up' : 'down'} ${Math.abs(change * 100).toFixed(1)}%.` +
    (last.sma200 !== null
      ? ` The last close is ${last.close >= last.sma200 ? 'above' : 'below'} its 200-day average.`
      : '');
  return (
    <TimeChart
      width={width}
      height={height}
      times={times}
      yDomain={domain}
      formatY={format}
      label={label}
      marks={marks}
      focusY={(i) => shown[i]!.close}
      tooltip={(i) => {
        const p = shown[i]!;
        return (
          <>
            <span className="caption">{formatDay(times[i]!)}</span>
            <strong className="figure">{format(p.close)}</strong>
            {p.sma200 !== null && (
              <span className="caption">{((p.close / p.sma200 - 1) * 100).toFixed(1)}% vs 200-day average</span>
            )}
          </>
        );
      }}
      describe={(i) => `${formatDay(times[i]!)}: ${format(shown[i]!.close)}`}
    />
  );
}

/** The legend for the reference lines, as words beside a swatch: the subject line needs none. */
export function PriceLegend() {
  return (
    <span className="isa-chart__legend caption">
      <span className="isa-chart__key isa-chart__key--sma50" aria-hidden="true" /> 50-day average
      <span className="isa-chart__key isa-chart__key--sma200" aria-hidden="true" /> 200-day average
    </span>
  );
}
