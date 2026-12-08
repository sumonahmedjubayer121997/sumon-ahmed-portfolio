import type { Meta, StoryObj } from '@storybook/react-vite';
import { AxisBottom, AxisLeft } from '@visx/axis';
import { Group } from '@visx/group';
import { scaleLinear, scaleTime } from '@visx/scale';
import { LinePath } from '@visx/shape';
import { Card } from '../components/Card';
import { ChartFrame } from '../charts/ChartFrame';
import { CorrelationHeatmap, HeatLegend } from '../charts/CorrelationHeatmap';
import { CrosshairProvider } from '../charts/crosshair';
import { DivergingBars } from '../charts/DivergingBars';
import { HexCartogram } from '../charts/HexCartogram';
import { IndexedChart } from '../charts/IndexedChart';
import { LineChart } from '../charts/LineChart';
import { PriceChart, PriceLegend } from '../charts/PriceChart';
import { ReturnHistogram } from '../charts/ReturnHistogram';
import { UnderwaterChart } from '../charts/UnderwaterChart';
import { StackLegend, WeightRiskStack } from '../charts/WeightRiskStack';
import { empty, failed, loading, ready } from '../state';
import { priceSeries, underwater } from './fixtures';

const meta: Meta = {
  title: 'Charts',
  parameters: { layout: 'padded' },
  decorators: [(Story) => <div style={{ maxWidth: '48rem' }}>{Story()}</div>],
};
export default meta;

const prices = priceSeries(7);
const gbp = (v: number) => `£${v.toFixed(0)}`;

/**
 * Step 35: one line chart from raw visx, with no abstraction: a scale, an axis, a path. Fixed size, no states,
 * no hover, no table. Compare with "Line chart from primitives", which gets all of those for free.
 */
export const RawVisxLineChart: StoryObj = {
  render: () => {
    const width = 640;
    const height = 220;
    const m = { top: 12, right: 12, bottom: 26, left: 44 };
    const pts = prices.map((p) => ({ t: Date.parse(p.date), v: p.close }));
    const x = scaleTime({ domain: [pts[0]!.t, pts.at(-1)!.t], range: [0, width - m.left - m.right] });
    const vs = pts.map((p) => p.v);
    const y = scaleLinear({
      domain: [Math.min(...vs), Math.max(...vs)],
      range: [height - m.top - m.bottom, 0],
      nice: true,
    });
    return (
      <svg width={width} height={height} role="img" aria-label="A raw visx line chart of a sample price series.">
        <Group left={m.left} top={m.top}>
          <LinePath data={pts} x={(p) => x(p.t)} y={(p) => y(p.v)} className="isa-chart__subject" />
          <AxisLeft
            scale={y}
            numTicks={5}
            tickLabelProps={() => ({
              className: 'isa-chart__tick',
              fontSize: 11,
              textAnchor: 'end',
              dx: -4,
              dy: '0.33em',
            })}
          />
          <AxisBottom
            scale={x}
            top={height - m.top - m.bottom}
            numTicks={5}
            tickLabelProps={() => ({ className: 'isa-chart__tick', fontSize: 11, textAnchor: 'middle' })}
          />
        </Group>
      </svg>
    );
  },
};

const line = prices.map((p) => ({ date: p.date, value: p.close }));
export const LineFromPrimitivesReady: StoryObj = {
  render: () => <LineChart label="Sample price" format={gbp} state={ready(line)} />,
};
export const LineFromPrimitivesLoading: StoryObj = {
  render: () => <LineChart label="Sample price" format={gbp} state={loading} />,
};
export const LineFromPrimitivesEmpty: StoryObj = {
  render: () => <LineChart label="Sample price" format={gbp} state={empty} />,
};
export const LineFromPrimitivesError: StoryObj = {
  render: () => <LineChart label="Sample price" format={gbp} state={failed('The prices could not be loaded.')} />,
};

/** Hover the price chart and the crosshair moves on the drawdown chart too: one instrument, two views. */
export const PriceAndUnderwaterSharedCrosshair: StoryObj = {
  render: () => (
    <Card>
      <span className="micro">Price · 400 days</span>
      <CrosshairProvider>
        <ChartFrame state={ready(prices)} height={240}>
          {(d, s) => <PriceChart points={d} format={gbp} name="Sample Co" {...s} />}
        </ChartFrame>
        <PriceLegend />
        <span className="micro">Below the running peak</span>
        <ChartFrame state={ready(underwater(prices))} height={140}>
          {(d, s) => <UnderwaterChart points={d} label="Sample Co" {...s} />}
        </ChartFrame>
      </CrosshairProvider>
    </Card>
  ),
};

export const IndexedComparison: StoryObj = {
  render: () => (
    <Card>
      <span className="micro">Indexed to 100 · click a label to isolate, shift-click to add</span>
      <ChartFrame
        state={ready([
          { key: 'a', label: 'VWRL', points: priceSeries(3, 250).map((p) => ({ date: p.date, close: p.close })) },
          {
            key: 'b',
            label: 'MSFT',
            points: priceSeries(11, 250, 0.001).map((p) => ({ date: p.date, close: p.close * 3 })),
          },
          {
            key: 'c',
            label: 'ASML',
            points: priceSeries(23, 250, -0.0005).map((p) => ({ date: p.date, close: p.close * 7 })),
          },
        ])}
        height={260}
      >
        {(d, s) => <IndexedChart series={d} {...s} />}
      </ChartFrame>
    </Card>
  ),
};

const drift = [
  { key: 'VWRL', label: 'VWRL', value: 0.1149 },
  { key: 'SGLT', label: 'SGLT', value: 0.0129 },
  { key: 'ULVR', label: 'ULVR', value: -0.0147 },
  { key: 'MSFT', label: 'MSFT', value: -0.0383 },
  { key: 'ASML', label: 'ASML', value: -0.0747 },
];
export const DriftDivergingBars: StoryObj = {
  render: () => (
    <Card>
      <span className="micro">Drift from target · dashed lines are the ±5 pp band</span>
      <ChartFrame state={ready(drift)} height={170}>
        {(d, s) => (
          <DivergingBars
            rows={d}
            width={s.width}
            band={0.05}
            format={(v) => `${v > 0 ? '+' : '−'}${Math.abs(v * 100).toFixed(1)} pp`}
            label="Drift from target for five holdings."
          />
        )}
      </ChartFrame>
    </Card>
  ),
};

const holdings = [
  { key: 'VWRL', label: 'VWRL', weight: 0.6, riskShare: 0.55 },
  { key: 'ASML', label: 'ASML', weight: 0.08, riskShare: 0.22 },
  { key: 'MSFT', label: 'MSFT', weight: 0.12, riskShare: 0.13 },
  { key: 'SGLT', label: 'SGLT', weight: 0.15, riskShare: 0.04 },
  { key: 'ULVR', label: 'ULVR', weight: 0.03, riskShare: 0.04 },
  { key: 'GOLD', label: 'GOLD', weight: 0.02, riskShare: 0.02 },
];
export const WeightAgainstRisk: StoryObj = {
  render: () => (
    <Card>
      <span className="micro">Weight against share of risk</span>
      <ChartFrame state={ready(holdings)} height={130}>
        {(d, s) => <WeightRiskStack holdings={d} width={s.width} portfolioVol={0.124} />}
      </ChartFrame>
      <StackLegend holdings={holdings} />
    </Card>
  ),
};

const tickers = ['VWRL', 'MSFT', 'ASML', 'TSM', 'ULVR', 'SGLT'];
const rho: Record<string, number> = {
  'ASML|TSM': 0.82,
  'ASML|MSFT': 0.58,
  'MSFT|TSM': 0.55,
  'MSFT|VWRL': 0.71,
  'ASML|VWRL': 0.62,
  'TSM|VWRL': 0.6,
  'ULVR|VWRL': 0.41,
  'SGLT|VWRL': -0.12,
  'SGLT|ULVR': 0.15,
};
const pairs = tickers.flatMap((a, i) =>
  tickers.slice(i + 1).map((b) => ({ a, b, rho: rho[[a, b].sort().join('|')] ?? 0.05, n: 251 })),
);
export const CorrelationClustered: StoryObj = {
  render: () => (
    <Card>
      <span className="micro">Correlation of daily returns · clustered</span>
      <HeatLegend />
      <ChartFrame state={ready(pairs)} height={290}>
        {(d, s) => <CorrelationHeatmap tickers={tickers} pairs={d} width={s.width} />}
      </ChartFrame>
    </Card>
  ),
};

/** A stable-NAV money-market fund never moves, so its correlation with anything is undefined (0/0). */
const withCash = [
  { a: 'SGLB.L', b: 'SUSA', rho: 0.71, n: 250 },
  { a: 'SGLB.L', b: 'MMF', rho: null, n: 250 },
  { a: 'SUSA', b: 'MMF', rho: null, n: 250 },
];
export const CorrelationWithUndefinedPair: StoryObj = {
  render: () => (
    <Card>
      <span className="micro">Correlation of daily returns · one holding never moved</span>
      <HeatLegend />
      <ChartFrame state={ready(withCash)} height={140}>
        {(d, s) => <CorrelationHeatmap tickers={['SGLB.L', 'SUSA', 'MMF']} pairs={d} width={s.width} />}
      </ChartFrame>
    </Card>
  ),
};

const returns = Array.from({ length: 2400 }, (_, i) => {
  const u = Math.sin(i * 12.9898) * 43758.5453;
  const r = (u - Math.floor(u) - 0.5) * 0.12;
  return i % 97 === 0 ? r - 0.12 : r; // a few fat-tail months
});
export const ReturnDistribution: StoryObj = {
  render: () => (
    <Card>
      <span className="micro">21-day returns</span>
      <ChartFrame
        state={ready(returns)}
        height={220}
        caption={() =>
          'Bins by the Freedman–Diaconis rule; the dotted curve is a normal distribution with the same mean and spread.'
        }
      >
        {(d, s) => <ReturnHistogram returns={d} varFraction={0.071} esLabel="£5,559" horizonDays={21} {...s} />}
      </ChartFrame>
    </Card>
  ),
};

const exposure = [
  { country: 'US', weight: 0.58 },
  { country: 'GB', weight: 0.21 },
  { country: 'IE', weight: 0.09 },
  { country: 'TW', weight: 0.07 },
  { country: 'NL', weight: 0.05 },
];
/** The same data twice. Show both to someone and keep the one they read faster (guide chapter 25). */
export const ExposureBarsAndHexCartogram: StoryObj = {
  render: () => (
    <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
      <Card>
        <span className="micro">Exposure by domicile · bars</span>
        <ChartFrame state={ready(exposure)} height={170}>
          {(d, s) => (
            <DivergingBars
              rows={d.map((e) => ({ key: e.country, label: e.country, value: e.weight }))}
              width={s.width}
              format={(v) => `${(v * 100).toFixed(1)}%`}
              label="Exposure by domicile."
            />
          )}
        </ChartFrame>
      </Card>
      <Card>
        <span className="micro">Exposure by domicile · hex cartogram</span>
        <ChartFrame state={ready(exposure)} height={240}>
          {(d, s) => <HexCartogram exposure={d} width={s.width} />}
        </ChartFrame>
      </Card>
    </div>
  ),
};
