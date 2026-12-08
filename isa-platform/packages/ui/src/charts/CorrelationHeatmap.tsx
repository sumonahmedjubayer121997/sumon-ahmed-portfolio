import { clusterOrder } from '@isa/domain';
import { useMemo, useState } from 'react';
import { ChartSvg } from './ChartFrame';
import { ChartTooltip } from './ChartTooltip';
import { marginFor } from './text';

export interface CorrelationPair {
  a: string;
  b: string;
  /** Null when undefined: one of the two did not move in the window, so the ratio is 0/0. */
  rho: number | null;
  n: number;
}

/** Five steps on a fixed −1…1 domain, with neutral grey around zero (never a hue at the midpoint). */
export function rhoBin(rho: number): 0 | 1 | 2 | 3 | 4 {
  if (rho < -0.6) return 0;
  if (rho < -0.2) return 1;
  if (rho <= 0.2) return 2;
  if (rho <= 0.6) return 3;
  return 4;
}

/**
 * The correlation matrix (guide chapter 24), ordered by clustering so that correlated holdings form visible
 * blocks: the blocks are the finding. Lower triangle only (the upper half repeats it), no diagonal of 1.00s,
 * values printed for twelve or fewer holdings, and the colour domain fixed at −1…1 so a weak matrix looks weak.
 * Hover highlights a row and column and shows the number of observations behind the figure.
 */
export function CorrelationHeatmap({
  tickers,
  pairs,
  width,
  selected,
}: {
  tickers: readonly string[];
  pairs: readonly CorrelationPair[];
  width: number;
  selected?: string | undefined;
}) {
  const lookup = useMemo(
    () => new Map(pairs.flatMap((p) => [[`${p.a}|${p.b}`, p] as const, [`${p.b}|${p.a}`, p] as const])),
    [pairs],
  );
  const order = useMemo(
    () => clusterOrder([...tickers], (a, b) => lookup.get(`${a}|${b}`)?.rho ?? null),
    [tickers, lookup],
  );
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null);
  const left = marginFor(order, 10);
  const n = order.length;
  const cell = Math.max(18, Math.min(56, Math.floor((width - left - 8) / Math.max(1, n - 1))));
  const top = 4;
  const height = top + (n - 1) * cell + 24;
  const showValues = n <= 12;
  const strongest = pairs.reduce<(CorrelationPair & { rho: number }) | null>(
    (m, p) => (p.rho !== null && (!m || Math.abs(p.rho) > Math.abs(m.rho)) ? { ...p, rho: p.rho } : m),
    null,
  );
  const undefinedCount = pairs.filter((p) => p.rho === null).length;
  const label =
    `Correlation of daily returns between ${n} holdings, ordered so that similar holdings sit together.` +
    (strongest ? ` The strongest pair is ${strongest.a} and ${strongest.b} at ${strongest.rho.toFixed(2)}.` : '') +
    (undefinedCount
      ? ` ${undefinedCount} pair${undefinedCount === 1 ? ' is' : 's are'} undefined because a holding did not move.`
      : '');
  const hp = hover ? lookup.get(`${order[hover.r]}|${order[hover.c]}`) : undefined;

  return (
    <>
      <ChartSvg label={label} width={width} height={height} onPointerLeave={() => setHover(null)}>
        {order.slice(1).map((rowT, ri) => {
          const r = ri + 1;
          const y = top + ri * cell;
          return (
            <g key={rowT}>
              <text
                className={`isa-chart__row-label${hover && hover.r === r ? ' is-strong' : ''}`}
                x={left - 8}
                y={y + cell / 2}
                dy="0.33em"
                textAnchor="end"
              >
                {rowT}
              </text>
              {order.slice(0, r).map((colT, c) => {
                const p = lookup.get(`${rowT}|${colT}`);
                const x = left + c * cell;
                const dim = selected !== undefined && rowT !== selected && colT !== selected;
                const lit = hover && (hover.r === r || hover.c === c);
                return (
                  <g key={colT} onPointerEnter={() => setHover({ r, c })} className={dim ? 'is-dim' : undefined}>
                    <rect
                      className={
                        p && p.rho !== null ? `isa-heat isa-heat--${rhoBin(p.rho)}` : 'isa-heat isa-heat--none'
                      }
                      x={x + 1}
                      y={y + 1}
                      width={cell - 2}
                      height={cell - 2}
                      rx={3}
                    />
                    {lit && (
                      <rect className="isa-heat__ring" x={x + 1} y={y + 1} width={cell - 2} height={cell - 2} rx={3} />
                    )}
                    {showValues && p && cell >= 30 && (
                      <text
                        className={`isa-heat__value isa-heat__value--${p.rho === null ? 2 : rhoBin(p.rho)}`}
                        x={x + cell / 2}
                        y={y + cell / 2}
                        dy="0.33em"
                        textAnchor="middle"
                      >
                        {p.rho === null ? '—' : p.rho.toFixed(2)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
        {order.slice(0, -1).map((colT, c) => (
          <text
            key={colT}
            className={`isa-chart__row-label${hover && hover.c === c ? ' is-strong' : ''}`}
            x={left + c * cell + cell / 2}
            y={top + (n - 1) * cell + 14}
            textAnchor="middle"
          >
            {colT}
          </text>
        ))}
      </ChartSvg>
      {hover && hp && (
        <ChartTooltip left={left + hover.c * cell + cell / 2} top={top + (hover.r - 1) * cell} containerWidth={width}>
          <span className="card-title">
            {hp.a} · {hp.b}
          </span>
          {hp.rho === null ? (
            <span className="caption">Undefined: one of the two did not move in this window.</span>
          ) : (
            <>
              <strong className="figure">{hp.rho.toFixed(2)}</strong>
              <span className="caption">from {hp.n} days of overlapping returns</span>
            </>
          )}
        </ChartTooltip>
      )}
    </>
  );
}

export const heatmapHeight = (n: number, width: number) => {
  const cell = Math.max(18, Math.min(56, Math.floor((width - 60) / Math.max(1, n - 1))));
  return 4 + (n - 1) * cell + 24;
};

/** The colour key: five steps, with their ranges, above the matrix. */
export function HeatLegend() {
  const steps = ['−1 to −0.6', '−0.6 to −0.2', '−0.2 to 0.2', '0.2 to 0.6', '0.6 to 1'];
  return (
    <ul className="isa-chart__heat-legend" aria-label="Colour key: correlation from −1 to 1">
      {steps.map((s, i) => (
        <li key={s}>
          <span className={`isa-chart__swatch isa-heat--${i}`} aria-hidden="true" />
          <span className="caption">{s}</span>
        </li>
      ))}
    </ul>
  );
}
