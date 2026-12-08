import { historicalTailRisk, logReturns, rollingSums, type RiskData } from '@isa/domain';
import {
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  formatGbpSummary,
  Grid,
  Section,
  Skeleton,
  StateView,
  StatTile,
  ChartFrame,
  CorrelationHeatmap,
  CrosshairProvider,
  Disclosure,
  HeatLegend,
  heatmapHeight,
  LineChart,
  ReturnHistogram,
  StackLegend,
  UnderwaterChart,
  WeightRiskStack,
  ready,
  type DataState,
} from '@isa/ui';
import { memo, useMemo } from 'react';
import { useRisk } from '../api/queries';
import { useFilters } from '../lib/filters';
import { fmtNumber, fmtPct } from '../lib/format';
import { toState } from '../lib/state';
import { CardBoundary } from '../shell/CardBoundary';

/**
 * "What would a bad month cost, and which holding drives it?" Ordered from the figure easiest to act on to the
 * one needing most context. Selecting a holding filters the correlation pairs (cross-filtering, chapter 19): the
 * selection lives in the URL, so every view of this screen can share it.
 */
export default function Risk() {
  const query = useRisk();
  const [filters, setFilters] = useFilters();
  const selected = filters.ticker;
  const toggle = (ticker: string) => setFilters({ ticker: selected === ticker ? undefined : ticker });
  // One stable state object while the data is unchanged, so the charts below that ignore the selection can skip
  // re-rendering when it changes (D-027).
  const { status, data, error } = query;
  const state = useMemo(
    () =>
      toState(
        query,
        (d) => d,
        (d) => d.contributions.length === 0,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the query's identity changes every render
    [status, data, error],
  );
  const es = query.data?.data.expectedShortfall;
  // Negative when even the worst 5% of periods were gains: a cash-like portfolio, or a short, calm record. "A bad
  // month costs about −£13,033" said the opposite of the truth (found at scale in step 50).
  const gained = es?.gbp != null && es.gbp < 0;

  return (
    <>
      <header className="isa-screen-head">
        <div className="isa-screen-head__text">
          <span className="micro">{gained ? 'Even a bad month gained about' : 'A bad month costs about'}</span>
          <h1 className="hero">{es?.gbp != null ? formatGbpSummary(Math.abs(es.gbp)) : query.isPending ? '…' : '—'}</h1>
          <p className="caption measure">
            {gained ? 'The average result' : 'The average loss'} in the worst{' '}
            {es ? fmtPct(1 - es.confidence).replace('.00', '') : '5%'} of {es?.horizonTradingDays ?? 21}-trading-day
            periods, from today&apos;s holdings at today&apos;s weights through their price history (historical
            simulation, not a normal curve).
            {gained &&
              ' No period in the record lost money. A record that calm is short or unusual: read it as a limit of the history, not as safety.'}
          </p>
        </div>
      </header>

      <Section label="Summary">
        <Grid>
          <CardBoundary label="Volatility">
            <StatTile
              label="Volatility, annual"
              state={mapState(state, (d) =>
                d.portfolioVolAnnualised === null ? null : { value: fmtPct(d.portfolioVolAnnualised) },
              )}
            />
          </CardBoundary>
          <CardBoundary label="Drawdown now">
            <StatTile
              label="Below the peak now"
              state={mapState(state, (d) =>
                d.drawdown.current === null ? null : { value: fmtPct(Math.abs(d.drawdown.current)) },
              )}
            />
          </CardBoundary>
          <CardBoundary label="Effective holdings">
            <StatTile
              label="Effective number of holdings"
              state={mapState(state, (d) =>
                d.effectiveHoldings === null ? null : { value: d.effectiveHoldings.toFixed(1) },
              )}
            />
          </CardBoundary>
          <CardBoundary label="Deepest drawdown">
            <StatTile
              label="Deepest fall in the history"
              state={mapState(state, (d) =>
                d.drawdown.max === null ? null : { value: fmtPct(Math.abs(d.drawdown.max)) },
              )}
            />
          </CardBoundary>
        </Grid>
      </Section>

      <Section label="Which holding drives it">
        <CardBoundary label="Risk contribution">
          <Card as="section" aria-label="Risk contribution">
            <ChartFrame state={state} height={130} emptyTitle="No holdings yet">
              {(d, size) => (
                <WeightRiskStack
                  holdings={d.contributions.map((c) => ({
                    key: c.ticker,
                    label: c.ticker,
                    weight: c.weight,
                    riskShare: c.riskShare ?? 0,
                  }))}
                  width={size.width}
                  portfolioVol={d.portfolioVolAnnualised}
                  selected={selected}
                  onSelect={toggle}
                />
              )}
            </ChartFrame>
            {query.data && (
              <StackLegend
                holdings={query.data.data.contributions.map((c) => ({
                  key: c.ticker,
                  label: c.ticker,
                  weight: c.weight,
                  riskShare: c.riskShare ?? 0,
                }))}
              />
            )}
            <StateView state={state} loading={() => null} empty={() => null} error={() => null}>
              {(d) => (
                <Disclosure summary="View as table, and select a holding">
                  <DataTable
                    caption="Each holding's share of portfolio risk against its weight. Select a holding to filter the other charts."
                    rows={d.contributions}
                    rowKey={(c) => String(c.instrumentId)}
                    columns={[
                      {
                        key: 'ticker',
                        header: 'Holding',
                        render: (c) => (
                          <button
                            type="button"
                            className="isa-chip"
                            aria-pressed={selected === c.ticker}
                            onClick={() => toggle(c.ticker)}
                          >
                            {c.ticker}
                          </button>
                        ),
                      },
                      { key: 'weight', header: 'Weight', align: 'right', render: (c) => fmtPct(c.weight) },
                      { key: 'risk', header: 'Risk share', align: 'right', render: (c) => fmtPct(c.riskShare) },
                      {
                        key: 'ratio',
                        header: 'Risk per weight',
                        align: 'right',
                        render: (c) =>
                          c.riskShare === null || !c.weight ? '—' : `${fmtNumber(c.riskShare / c.weight)}×`,
                      },
                    ]}
                  />
                </Disclosure>
              )}
            </StateView>
          </Card>
        </CardBoundary>
      </Section>

      <Section label="How the holdings move together">
        <CardBoundary label="Correlation">
          <Card as="section" aria-label="Correlation">
            {selected && (
              <p className="caption">
                Showing pairs with <strong>{selected}</strong>{' '}
                <Button variant="ghost" onClick={() => setFilters({ ticker: undefined })}>
                  Clear
                </Button>
              </p>
            )}
            <HeatLegend />
            <CorrelationCard state={state} selected={selected} />
          </Card>
        </CardBoundary>
      </Section>

      <Section label="The record behind it">
        <CardBoundary label="Portfolio history">
          <Card as="section" aria-label="Portfolio history">
            <HistoryCharts state={state} />
          </Card>
        </CardBoundary>
      </Section>

      <Section label="What a bad month looks like">
        <CardBoundary label="Return distribution">
          <Card as="section" aria-label="Return distribution">
            <DistributionChart state={state} esGbp={es?.gbp ?? null} />
          </Card>
        </CardBoundary>
      </Section>

      <Section label="Stress scenarios">
        <CardBoundary label="Stress scenarios">
          <Card as="section" aria-label="Stress scenarios">
            <EmptyState title="No stress scenarios defined yet">
              Scenarios in pounds against today&apos;s value need you to choose the scenarios first (open question in
              DECISIONS D-027).
            </EmptyState>
          </Card>
        </CardBoundary>
      </Section>
    </>
  );
}

function mapState<T, U>(s: DataState<T>, f: (d: T) => U | null): DataState<U> {
  if (s.status !== 'ready') return s;
  const v = f(s.data);
  return v === null ? { status: 'empty' } : { status: 'ready', data: v };
}

function CorrelationCard({ state, selected }: { state: DataState<RiskData>; selected: string | undefined }) {
  return (
    <StateView
      state={state}
      loading={() => <Skeleton height="var(--s-9)" />}
      empty={() => <EmptyState title="No holdings yet" />}
      error={(m) => <ErrorState message={m} />}
    >
      {(d) => {
        const ticker = new Map(d.correlation.instruments.map((i) => [i.id, i.ticker]));
        const pairs = d.correlation.pairs.map((p) => ({
          a: ticker.get(p.i) ?? String(p.i),
          b: ticker.get(p.j) ?? String(p.j),
          rho: p.rho,
          n: p.n,
        }));
        if (pairs.length === 0)
          return (
            <EmptyState title="Not enough shared history">
              A correlation needs at least 200 overlapping trading days.
            </EmptyState>
          );
        const tickers = [...new Set(pairs.flatMap((p) => [p.a, p.b]))];
        return (
          <>
            <ChartFrame
              state={ready(pairs)}
              height={heatmapHeight(tickers)}
              table={() => <CorrelationTable data={d} selected={selected} />}
            >
              {(rows, size) => (
                <CorrelationHeatmap
                  tickers={tickers}
                  pairs={rows}
                  width={Math.min(size.width, 560)}
                  selected={selected}
                />
              )}
            </ChartFrame>
          </>
        );
      }}
    </StateView>
  );
}

const NO_SERIES: RiskData['drawdown']['series'] = [];

/** Today's holdings at today's weights through their history, and how far below its peak that portfolio has been. */
const HistoryCharts = memo(function HistoryCharts({ state }: { state: DataState<RiskData> }) {
  const series = state.status === 'ready' ? state.data.drawdown.series : NO_SERIES;
  const index = useMemo(() => series.map((p) => ({ date: p.date, value: p.index * 100 })), [series]);
  const under = useMemo(() => series.map((p) => ({ date: p.date, drawdown: p.drawdown })), [series]);
  const sub = <T,>(rows: T[]): DataState<T[]> =>
    state.status === 'ready' ? (rows.length > 1 ? ready(rows) : { status: 'empty' }) : state;
  return (
    <CrosshairProvider>
      <span className="micro">Today&apos;s holdings, indexed to 100</span>
      <LineChart
        state={sub(index)}
        height={220}
        format={(v) => v.toFixed(0)}
        label="Today's holdings at today's weights, indexed to 100"
      />
      <span className="micro">Below the running peak</span>
      <ChartFrame state={sub(under)} height={140}>
        {(rows, size) => <UnderwaterChart points={rows} label="Today's holdings through their history" {...size} />}
      </ChartFrame>
    </CrosshairProvider>
  );
});

const HORIZON = 21;

/** The same overlapping 21-day returns the expected shortfall is computed from, so the chart and the figure agree. */
const DistributionChart = memo(function DistributionChart({
  state,
  esGbp,
}: {
  state: DataState<RiskData>;
  esGbp: number | null;
}) {
  const series = state.status === 'ready' ? state.data.drawdown.series : NO_SERIES;
  const returns = useMemo(
    () =>
      series.length > HORIZON * 12
        ? rollingSums(logReturns(series.map((p) => p.index)), HORIZON).map((r) => Math.exp(r) - 1)
        : [],
    [series],
  );
  const tail = useMemo(() => (returns.length ? historicalTailRisk(returns, 0.95) : null), [returns]);
  const s: DataState<number[]> =
    state.status === 'ready' ? (returns.length ? ready(returns) : { status: 'empty' }) : state;
  return (
    <ChartFrame
      state={s}
      height={240}
      emptyTitle="Not enough history"
      emptyText="A distribution needs about a year of prices."
      caption={(r) =>
        `${r.length} overlapping ${HORIZON}-trading-day periods. Bins by the Freedman–Diaconis rule; the dotted curve is a normal distribution with the same mean and spread.`
      }
    >
      {(r, size) => (
        <ReturnHistogram
          returns={r}
          varFraction={tail ? tail.var : null}
          esLabel={
            esGbp === null ? null : esGbp < 0 ? `a gain of ${formatGbpSummary(-esGbp)}` : formatGbpSummary(esGbp)
          }
          horizonDays={HORIZON}
          {...size}
        />
      )}
    </ChartFrame>
  );
});

/** Pairs not involving the selected holding are dimmed, not hidden, so the context stays visible. */
function CorrelationTable({ data, selected }: { data: RiskData; selected: string | undefined }) {
  const ticker = new Map(data.correlation.instruments.map((i) => [i.id, i.ticker]));
  const rows = [...data.correlation.pairs]
    .map((p) => ({ ...p, a: ticker.get(p.i) ?? String(p.i), b: ticker.get(p.j) ?? String(p.j) }))
    // Strongest first; undefined pairs (a holding that never moved) last.
    .sort((x, y) => (y.rho === null ? -1 : Math.abs(y.rho)) - (x.rho === null ? -1 : Math.abs(x.rho)));
  if (rows.length === 0)
    return (
      <EmptyState title="Not enough shared history">
        A correlation needs at least 200 overlapping trading days.
      </EmptyState>
    );
  return (
    <div className="isa-table-wrap" tabIndex={0} role="region" aria-label="Correlation pairs">
      <table className="isa-table">
        <caption className="sr-only">Correlation of daily returns for each pair of holdings, strongest first</caption>
        <thead>
          <tr>
            <th scope="col">Pair</th>
            <th scope="col" className="is-num">
              Correlation
            </th>
            <th scope="col" className="is-num">
              Days
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const involved = !selected || r.a === selected || r.b === selected;
            return (
              <tr key={`${r.i}-${r.j}`} className={involved ? undefined : 'is-dim'}>
                <td>
                  {r.a} · {r.b}
                </td>
                <td className="is-num">
                  {r.rho === null ? (
                    <abbr title="Undefined: one of the two did not move in this window">—</abbr>
                  ) : (
                    fmtNumber(r.rho)
                  )}
                </td>
                <td className="is-num">{r.n}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
