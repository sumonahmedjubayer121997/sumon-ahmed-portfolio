import { useMemo } from 'react';
import { MAX_SERIES_PER_CHART } from '../series';
import { ChartSvg } from './ChartFrame';
import { marginFor } from './text';

export interface StackHolding {
  key: string;
  label: string;
  weight: number;
  riskShare: number;
}

const BAR = 28;
const GAP = 2; // background between segments, so adjacent blocks of similar colour stay separate

/**
 * Weight against share of risk, as two bars that each sum to 100% (guide chapter 23). The gap between a holding's
 * two segments is the finding: a position at 8% of the portfolio carrying 22% of its risk. The four largest risk
 * contributors get series colours; the rest fold into "Other". The total portfolio volatility is printed, because
 * the risk shares sum to a real quantity.
 */
export function WeightRiskStack({
  holdings,
  width,
  portfolioVol,
  selected,
  onSelect,
}: {
  holdings: readonly StackHolding[];
  width: number;
  portfolioVol: number | null;
  selected?: string | undefined;
  onSelect?: (key: string) => void;
}) {
  const segments = useMemo(() => {
    const sorted = [...holdings].sort((a, b) => b.riskShare - a.riskShare);
    const lead = sorted.slice(0, MAX_SERIES_PER_CHART).map((h, i) => ({ ...h, cls: `isa-chart__fill-${i + 1}` }));
    const rest = sorted.slice(MAX_SERIES_PER_CHART);
    if (rest.length) {
      lead.push({
        key: '__other',
        label: `Other (${rest.length})`,
        weight: rest.reduce((s, h) => s + h.weight, 0),
        riskShare: rest.reduce((s, h) => s + h.riskShare, 0),
        cls: 'isa-chart__fill-other',
      });
    }
    return lead;
  }, [holdings]);
  const left = marginFor(['Share of risk', 'Weight'], 14);
  const innerW = Math.max(40, width - left - 8);
  const rows = [
    { key: 'weight', label: 'Weight', value: (s: (typeof segments)[number]) => s.weight },
    { key: 'risk', label: 'Share of risk', value: (s: (typeof segments)[number]) => s.riskShare },
  ];
  const height = 20 + rows.length * (BAR + 22);
  const describe = segments
    .map(
      (s) =>
        `${s.label} ${(s.weight * 100).toFixed(1)}% of the portfolio and ${(s.riskShare * 100).toFixed(1)}% of its risk`,
    )
    .join('; ');
  return (
    <ChartSvg label={`Weight against share of portfolio risk: ${describe}.`} width={width} height={height}>
      {portfolioVol !== null && (
        <text className="isa-chart__note-text" x={left} y={12}>
          Together: {(portfolioVol * 100).toFixed(1)}% annual volatility
        </text>
      )}
      {rows.map((row, r) => {
        let acc = 0;
        const y = 20 + r * (BAR + 22);
        return (
          <g key={row.key}>
            <text className="isa-chart__row-label" x={left - 10} y={y + BAR / 2} dy="0.33em" textAnchor="end">
              {row.label}
            </text>
            {segments.map((s) => {
              const w = row.value(s) * innerW;
              const x0 = left + acc * innerW;
              acc += row.value(s);
              if (w <= 0) return null;
              const dim = selected !== undefined && selected !== s.key;
              return (
                <g
                  key={s.key}
                  className={`${dim ? 'is-dim' : ''}${onSelect && s.key !== '__other' ? ' is-interactive' : ''}`}
                  onClick={onSelect && s.key !== '__other' ? () => onSelect(s.key) : undefined}
                >
                  <rect className={s.cls} x={x0 + GAP / 2} y={y} width={Math.max(0, w - GAP)} height={BAR} rx={2} />
                  {w >= 44 && (
                    <text
                      className="isa-chart__seg-label"
                      x={x0 + w / 2}
                      y={y + BAR / 2}
                      dy="0.33em"
                      textAnchor="middle"
                    >
                      {s.label.startsWith('Other') ? 'Other' : s.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        );
      })}
    </ChartSvg>
  );
}

/** The key for the stack, as text with swatches: ticker, weight, share of risk. */
export function StackLegend({ holdings }: { holdings: readonly StackHolding[] }) {
  const sorted = [...holdings].sort((a, b) => b.riskShare - a.riskShare);
  const lead = sorted.slice(0, MAX_SERIES_PER_CHART);
  const rest = sorted.slice(MAX_SERIES_PER_CHART);
  return (
    <ul className="isa-chart__key-list">
      {lead.map((h, i) => (
        <li key={h.key}>
          <span className={`isa-chart__swatch isa-chart__fill-${i + 1}`} aria-hidden="true" />
          <span className="card-title">{h.label}</span>
          <span className="caption tabular">
            {(h.weight * 100).toFixed(1)}% of the money, {(h.riskShare * 100).toFixed(1)}% of the risk
          </span>
        </li>
      ))}
      {rest.length > 0 && (
        <li>
          <span className="isa-chart__swatch isa-chart__fill-other" aria-hidden="true" />
          <span className="card-title">Other</span>
          <span className="caption">{rest.map((h) => h.label).join(', ')}</span>
        </li>
      )}
    </ul>
  );
}
