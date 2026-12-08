import { freedmanDiaconis, meanAndStdev, normalPdf } from '@isa/domain';
import { Group } from '@visx/group';
import { scaleLinear } from '@visx/scale';
import { LinePath } from '@visx/shape';
import { useMemo } from 'react';
import { ChartAxisBottom, ChartAxisLeft, ChartGrid } from './axes';
import { ChartSvg } from './ChartFrame';
import { marginFor, pctTickFormat } from './text';

const TOP = 22;
const BOTTOM = 26;

/**
 * The distribution of returns over the expected-shortfall horizon, with a normal curve for reference (guide
 * chapter 24): the point of the curve is that it does not fit; real returns have fatter tails, which is why
 * expected shortfall uses historical simulation. Bins follow the Freedman–Diaconis rule, never chosen by eye; the
 * worst-5% boundary is marked and labelled with the expected shortfall in pounds.
 */
export function ReturnHistogram({
  returns,
  width,
  height,
  varFraction,
  esLabel,
  horizonDays,
}: {
  returns: readonly number[];
  width: number;
  height: number;
  /** The loss at the worst-5% boundary, as a positive fraction. */
  varFraction: number | null;
  esLabel: string | null;
  horizonDays: number;
}) {
  const hist = useMemo(() => freedmanDiaconis(returns), [returns]);
  const { mu, sigma } = useMemo(() => meanAndStdev(returns), [returns]);
  const innerH = height - TOP - BOTTOM;
  const yMax = Math.max(...hist.bins.map((b) => b.count));
  const y = useMemo(() => scaleLinear<number>({ domain: [0, yMax], range: [innerH, 0], nice: true }), [yMax, innerH]);
  const left = useMemo(() => marginFor(y.ticks(4).map(String)), [y]);
  const innerW = Math.max(40, width - left - 12);
  const x = useMemo(
    () => scaleLinear<number>({ domain: [hist.bins[0]!.x0, hist.bins.at(-1)!.x1], range: [0, innerW] }),
    [hist, innerW],
  );
  const pctTick = useMemo(() => pctTickFormat(...(x.domain() as [number, number])), [x]);
  const curve = useMemo(() => {
    const steps = 80;
    const [a, b] = x.domain() as [number, number];
    return Array.from({ length: steps + 1 }, (_, i) => {
      const v = a + ((b - a) * i) / steps;
      return { v, c: normalPdf(v, mu, sigma) * returns.length * hist.binWidth };
    });
  }, [x, mu, sigma, returns.length, hist.binWidth]);
  const cut = varFraction !== null ? -varFraction : null;
  // When even the worst 5% of periods were gains (a cash-like portfolio, a short history in a rising market), say so.
  const p1 = (v: number) => `${(v * 100).toFixed(1)}%`;
  const tailText =
    varFraction === null
      ? 'The size of the worst 5% is unknown'
      : varFraction > 0
        ? `The worst 5% are losses of ${p1(varFraction)} or more`
        : `Even the worst 5% are gains of ${p1(-varFraction)} or more`;
  const tail = returns.filter((r) => cut !== null && r <= cut).length;
  return (
    <ChartSvg
      label={`Distribution of ${returns.length} overlapping ${horizonDays}-trading-day returns. ${tailText}${esLabel ? `, averaging ${esLabel}` : ''}. A normal curve is drawn for reference.`}
      width={width}
      height={height}
    >
      <Group left={left} top={TOP}>
        <ChartGrid scale={y} width={innerW} numTicks={4} />
        {hist.bins.map((b) => (
          <rect
            key={b.x0}
            className={cut !== null && b.x1 <= cut ? 'isa-chart__hist-bar is-tail' : 'isa-chart__hist-bar'}
            x={x(b.x0) + 0.5}
            width={Math.max(0, x(b.x1) - x(b.x0) - 1)}
            y={y(b.count)}
            height={innerH - y(b.count)}
          />
        ))}
        <LinePath className="isa-chart__normal" data={curve} x={(p) => x(p.v)} y={(p) => y(p.c)} />
        {cut !== null && (
          <g className="isa-chart__note">
            <line x1={x(cut)} x2={x(cut)} y1={-8} y2={innerH} className="isa-chart__cut" />
            <text x={x(cut) + 4} y={-10}>
              Worst 5% ({tail}){esLabel ? ` · average ${esLabel}` : ''}
            </text>
          </g>
        )}
        <ChartAxisLeft scale={y} numTicks={4} />
        <ChartAxisBottom scale={x} top={innerH} tickFormat={(v) => pctTick(Number(v))} />
      </Group>
    </ChartSvg>
  );
}
