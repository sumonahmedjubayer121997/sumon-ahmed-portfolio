import { Group } from '@visx/group';
import { scaleLinear } from '@visx/scale';
import { useMemo } from 'react';
import { ChartSvg } from './ChartFrame';
import { barPath } from './bars';
import { marginFor, measureText } from './text';

export interface BarRow {
  key: string;
  label: string;
  value: number;
}

const ROW = 30;
const BAR = 18;
const TOP = 8;
const INSIDE_FONT = '600 11px "Inter Variable", Inter, sans-serif';

/**
 * Horizontal bars about zero (guide chapter 23), for drift from target or any quantity with a meaningful zero,
 * and for plain exposure (all values ≥ 0). One colour: for drift, five points over is exactly as wrong as five
 * points under, so position carries the direction, not green or red. The domain always includes zero; an
 * optional band draws the rebalancing limits. Values sit at the bar end, inside when the bar is long enough.
 * Clicking a bar selects it (cross-filtering); a selection dims the others.
 */
export function DivergingBars({
  rows,
  width,
  format,
  label,
  band,
  selected,
  onSelect,
}: {
  rows: readonly BarRow[];
  width: number;
  format: (v: number) => string;
  label: string;
  band?: number | undefined;
  selected?: string | undefined;
  onSelect?: (key: string) => void;
}) {
  const left = useMemo(
    () =>
      marginFor(
        rows.map((r) => r.label),
        14,
      ),
    [rows],
  );
  const innerW = Math.max(40, width - left - 16);
  const height = TOP * 2 + rows.length * ROW;
  const x = useMemo(() => {
    const vs = rows.map((r) => r.value);
    const b = band ?? 0;
    return scaleLinear<number>({
      domain: [Math.min(0, -b, ...vs), Math.max(0, b, ...vs)],
      range: [0, innerW],
      nice: true,
    });
  }, [rows, band, innerW]);
  const zero = x(0);
  return (
    <ChartSvg label={label} width={width} height={height}>
      <Group left={left} top={TOP}>
        {band !== undefined && band > 0 && (
          <g className="isa-chart__band">
            <line x1={x(-band)} x2={x(-band)} y1={0} y2={rows.length * ROW} />
            <line x1={x(band)} x2={x(band)} y1={0} y2={rows.length * ROW} />
          </g>
        )}
        {rows.map((r, i) => {
          const y = i * ROW + (ROW - BAR) / 2;
          const end = x(r.value);
          const len = Math.abs(end - zero);
          const text = format(r.value);
          // Inside only when the label fits with room to spare; a short bar carries its value beside it.
          const inside = len >= measureText(text, INSIDE_FONT) + 14;
          const sign = Math.sign(r.value || 1);
          const tx = end + (inside ? -7 : 7) * sign;
          const anchor = inside ? (r.value >= 0 ? 'end' : 'start') : r.value >= 0 ? 'start' : 'end';
          const dim = selected !== undefined && selected !== r.key;
          return (
            <g
              key={r.key}
              className={`isa-chart__bar-row${dim ? ' is-dim' : ''}${onSelect ? ' is-interactive' : ''}`}
              onClick={onSelect ? () => onSelect(r.key) : undefined}
            >
              <rect x={-left} y={i * ROW} width={width} height={ROW} fill="transparent" />
              <text className="isa-chart__row-label" x={-10} y={y + BAR / 2} dy="0.33em" textAnchor="end">
                {r.label}
              </text>
              <path className="isa-chart__bar" d={barPath(zero, end, y, BAR)} />
              <text
                className={inside ? 'isa-chart__bar-label--inside' : 'isa-chart__bar-label'}
                x={tx}
                y={y + BAR / 2}
                dy="0.33em"
                textAnchor={anchor}
              >
                {text}
              </text>
            </g>
          );
        })}
        <line className="isa-chart__zero" x1={zero} x2={zero} y1={0} y2={rows.length * ROW} />
      </Group>
    </ChartSvg>
  );
}

export const barsHeight = (n: number) => TOP * 2 + n * ROW;
