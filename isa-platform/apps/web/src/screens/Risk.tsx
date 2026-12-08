import type { RiskData } from '@isa/domain';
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
  type DataState,
} from '@isa/ui';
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
  const state = toState(
    query,
    (d) => d,
    (d) => d.contributions.length === 0,
  );
  const es = query.data?.data.expectedShortfall;

  return (
    <>
      <header className="isa-screen-head">
        <div className="isa-screen-head__text">
          <span className="micro">A bad month costs about</span>
          <h1 className="hero">{es?.gbp != null ? formatGbpSummary(es.gbp) : query.isPending ? '…' : '—'}</h1>
          <p className="caption measure">
            The average loss in the worst {es ? fmtPct(1 - es.confidence).replace('.00', '') : '5%'} of{' '}
            {es?.horizonTradingDays ?? 21}-trading-day periods, from today&apos;s holdings at today&apos;s weights
            through their price history (historical simulation, not a normal curve).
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
            <StateView
              state={state}
              loading={() => <Skeleton height="var(--h-row-compact)" />}
              empty={() => <EmptyState title="No holdings yet" />}
              error={(m) => <ErrorState message={m} />}
            >
              {(d) => (
                <DataTable
                  caption="Each holding's share of portfolio risk against its weight. Select a holding to filter the correlations."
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
            <StateView
              state={state}
              loading={() => <Skeleton height="var(--h-row-compact)" />}
              empty={() => <EmptyState title="No holdings yet" />}
              error={(m) => <ErrorState message={m} />}
            >
              {(d) => <CorrelationTable data={d} selected={selected} />}
            </StateView>
          </Card>
        </CardBoundary>
      </Section>

      <Section label="Stress scenarios">
        <CardBoundary label="Stress scenarios">
          <Card as="section" aria-label="Stress scenarios">
            <EmptyState title="No stress scenarios defined yet">
              Scenarios in pounds against today&apos;s value arrive with the charts in Phase 4.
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

/** Pairs not involving the selected holding are dimmed, not hidden, so the context stays visible. */
function CorrelationTable({ data, selected }: { data: RiskData; selected: string | undefined }) {
  const ticker = new Map(data.correlation.instruments.map((i) => [i.id, i.ticker]));
  const rows = [...data.correlation.pairs]
    .map((p) => ({ ...p, a: ticker.get(p.i) ?? String(p.i), b: ticker.get(p.j) ?? String(p.j) }))
    .sort((x, y) => Math.abs(y.rho) - Math.abs(x.rho));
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
                <td className="is-num">{fmtNumber(r.rho)}</td>
                <td className="is-num">{r.n}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
