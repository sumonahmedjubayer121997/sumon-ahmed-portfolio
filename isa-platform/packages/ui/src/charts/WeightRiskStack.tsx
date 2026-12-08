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
 *
 * A holding that moves against the rest (bonds or gold beside equities, often) has a negative share: it offsets
 * risk, and the others' shares then sum to more than 100%. A stacked bar cannot draw a negative, so the risk bar
 * becomes "risk added", scaled to its own total, and the offsetting holdings are named in the legend (found at 50
 * holdings in step 50, where the bar ran off its edge).
 */
export function splitRisk(holdings: readonly StackHolding[]) {
  const adding = holdings.filter((h) => h.riskShare > 0);
  const offsetting = holdings.filter((h) => h.riskShare < 0).sort((a, b) => a.riskShare - b.riskShare);
  const added = adding.reduce((s, h) => s + h.riskShare, 0);
  return { adding, offsetting, added, offset: -offsetting.reduce((s, h) => s + h.riskShare, 0) };
}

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
  const { offsetting, added } = useMemo(() => splitRisk(holdings), [holdings]);
  const segments = useMemo(() => {
    const sorted = [...holdings].sort((a, b) => b.riskShare - a.riskShare);
    const lead = sorted
      .slice(0, MAX_SERIES_PER_CHART)
      .filter((h) => h.riskShare > 0)
      .map((h, i) => ({ ...h, bar: h.riskShare / added, cls: `isa-chart__fill-${i + 1}` }));
    const rest = sorted.filter((h) => !lead.some((l) => l.key === h.key));
    if (rest.length) {
      lead.push({
        key: '__other',
        label: `Other (${rest.length})`,
        weight: rest.reduce((s, h) => s + h.weight, 0),
        riskShare: rest.reduce((s, h) => s + h.riskShare, 0),
        bar: rest.reduce((s, h) => s + Math.max(0, h.riskShare), 0) / added,
        cls: 'isa-chart__fill-other',
      });
    }
    return lead;
  }, [holdings, added]);
  const riskLabel = offsetting.length ? 'Risk added' : 'Share of risk';
  const left = marginFor([riskLabel, 'Weight'], 14);
  const innerW = Math.max(40, width - left - 8);
  const rows = [
    { key: 'weight', label: 'Weight', value: (s: (typeof segments)[number]) => s.weight },
    { key: 'risk', label: riskLabel, value: (s: (typeof segments)[number]) => s.bar },
  ];
  const height = 20 + rows.length * (BAR + 22);
  const describe =
    segments
      .map(
        (s) =>
          `${s.label} ${(s.weight * 100).toFixed(1)}% of the portfolio and ${(s.riskShare * 100).toFixed(1)}% of its risk`,
      )
      .join('; ') +
    (offsetting.length ? `; ${offsetting.length} holding${offsetting.length === 1 ? '' : 's'} offset risk` : '');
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

const LIST_AT_MOST = 8;
const pct1 = (v: number) => `${(v * 100).toFixed(1)}%`;

/** The key for the stack, as text with swatches: ticker, weight, share of risk; then any holdings that offset it. */
export function StackLegend({ holdings }: { holdings: readonly StackHolding[] }) {
  const { offsetting, offset } = splitRisk(holdings);
  const sorted = [...holdings].sort((a, b) => b.riskShare - a.riskShare);
  const lead = sorted.slice(0, MAX_SERIES_PER_CHART).filter((h) => h.riskShare > 0);
  const rest = sorted.filter((h) => !lead.includes(h));
  const names = (hs: readonly StackHolding[]) =>
    hs.length > LIST_AT_MOST
      ? `${hs
          .slice(0, LIST_AT_MOST - 2)
          .map((h) => h.label)
          .join(', ')} and ${hs.length - (LIST_AT_MOST - 2)} more (see the table)`
      : hs.map((h) => h.label).join(', ');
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
          <span className="caption">{names(rest)}</span>
        </li>
      )}
      {offsetting.length > 0 && (
        <li className="isa-chart__key-note">
          <span className="caption">
            <strong>Offsetting risk:</strong> {names(offsetting)}. They move against the rest, so together they cancel{' '}
            {pct1(offset)} of it; the shares above add up to more than 100% by the same amount.
          </span>
        </li>
      )}
    </ul>
  );
}
