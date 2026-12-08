import { isPriceRange, PRICE_RANGES, type HoldingDetailData, type HoldingRow, type PriceRange } from '@isa/domain';
import {
  Badge,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  formatGbpSummary,
  Skeleton,
  StateView,
  type Column,
  ChartFrame,
  Chip,
  IndexedChart,
  MAX_SERIES_PER_CHART,
  ready,
  SegmentedControl,
  type DataState,
  type IndexedSeries,
} from '@isa/ui';
import { Link } from 'react-router';
import { useHoldings, useHoldingsCompared } from '../api/queries';
import { useFilters } from '../lib/filters';
import { fmtPct, fmtPp, fmtSignedPct } from '../lib/format';
import { toState } from '../lib/state';
import { CardBoundary } from '../shell/CardBoundary';
import { ScreenHead } from '../shell/ScreenHead';

export const HOLDING_COLUMNS: Column<HoldingRow>[] = [
  {
    key: 'ticker',
    header: 'Holding',
    render: (h) => (
      <span>
        <Link to={`/holdings/${encodeURIComponent(h.ticker)}`}>{h.ticker}</Link>{' '}
        <span className="caption">{h.isCore ? <Badge>Core</Badge> : null}</span>
      </span>
    ),
    sortValue: (h) => h.ticker,
  },
  {
    key: 'value',
    header: 'Value',
    align: 'right',
    render: (h) => formatGbpSummary(h.valueGbp),
    sortValue: (h) => h.valueGbp,
  },
  { key: 'weight', header: 'Weight', align: 'right', render: (h) => fmtPct(h.weight), sortValue: (h) => h.weight },
  { key: 'target', header: 'Target', align: 'right', render: (h) => fmtPct(h.target), sortValue: (h) => h.target },
  {
    key: 'drift',
    header: 'Drift',
    align: 'right',
    render: (h) => fmtPp(h.drift),
    sortValue: (h) => (h.drift === null ? null : Math.abs(h.drift)),
  },
  {
    key: 'gain',
    header: 'Unrealised',
    align: 'right',
    render: (h) => fmtSignedPct(h.unrealisedPct),
    sortValue: (h) => h.unrealisedPct,
  },
  {
    key: 'vol',
    header: 'Volatility',
    align: 'right',
    render: (h) => fmtPct(h.volAnnualised),
    sortValue: (h) => h.volAnnualised,
  },
  {
    key: 'risk',
    header: 'Risk share',
    align: 'right',
    render: (h) => fmtPct(h.riskShare),
    sortValue: (h) => h.riskShare,
  },
];

/** "What do I own, and in what proportion?" Sorting lives in the URL, so a sorted view is linkable. */
export function Holdings() {
  const query = useHoldings();
  const [filters, setFilters] = useFilters();
  const sort = { key: filters.sort ?? 'weight', dir: filters.dir ?? 'desc' };
  return (
    <>
      <ScreenHead title="Holdings" question="What do I own, and in what proportion?" />
      {query.data && query.data.data.holdings.length > 0 && (
        <div className="isa-section">
          <CardBoundary label="Comparison">
            <Comparison holdings={query.data.data.holdings} />
          </CardBoundary>
        </div>
      )}
      <div className="isa-section">
        <CardBoundary label="Holdings table">
          <Card as="section" aria-label="Holdings">
            <StateView
              state={toState(
                query,
                (d) => d,
                (d) => d.holdings.length === 0,
              )}
              loading={() => (
                <div aria-busy="true" className="isa-stack">
                  {[0, 1, 2, 3].map((i) => (
                    <Skeleton key={i} height="var(--h-row-compact)" />
                  ))}
                </div>
              )}
              empty={() => (
                <EmptyState title="No holdings yet">Positions appear after the first collection.</EmptyState>
              )}
              error={(m) => <ErrorState message={m} />}
            >
              {(d) => (
                <DataTable
                  caption="Holdings, with weight, drift and risk"
                  columns={HOLDING_COLUMNS}
                  rows={d.holdings}
                  rowKey={(h) => String(h.instrumentId)}
                  sort={sort}
                  onSort={(key, dir) => setFilters({ sort: key, dir })}
                  footer={
                    <tr>
                      <td>Total</td>
                      <td className="is-num">{formatGbpSummary(d.totals.valueGbp)}</td>
                      <td className="is-num">100.00%</td>
                      <td colSpan={2} />
                      <td className="is-num">
                        {fmtSignedPct(d.totals.costGbp > 0 ? d.totals.valueGbp / d.totals.costGbp - 1 : null)}
                      </td>
                      <td colSpan={2} />
                    </tr>
                  }
                />
              )}
            </StateView>
          </Card>
        </CardBoundary>
      </div>
    </>
  );
}

const RANGES = PRICE_RANGES.map((r) => ({ value: r, label: r }));

/**
 * Holdings with different prices on one chart, each indexed to 100 at the start of the range (guide chapter 22),
 * never on a second axis. Up to four, chosen here and kept in the URL; the four largest by default.
 */
function Comparison({ holdings }: { holdings: HoldingRow[] }) {
  const [filters, setFilters] = useFilters();
  const range: PriceRange = isPriceRange(filters.range) ? filters.range : '1Y';
  const byWeight = [...holdings].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0)).map((h) => h.ticker);
  const chosen = filters.compare
    ? filters.compare
        .split(',')
        .filter((t) => byWeight.includes(t))
        .slice(0, MAX_SERIES_PER_CHART)
    : byWeight.slice(0, MAX_SERIES_PER_CHART);
  const results = useHoldingsCompared(chosen, range);
  const toggle = (t: string) => {
    const next = chosen.includes(t) ? chosen.filter((x) => x !== t) : [...chosen, t].slice(0, MAX_SERIES_PER_CHART);
    setFilters({ compare: next.join(',') || undefined });
  };
  const failed = results.find((r) => r.isError);
  const state: DataState<IndexedSeries[]> = results.some((r) => r.isPending)
    ? { status: 'loading' }
    : failed
      ? { status: 'error', message: failed.error.message }
      : chosen.length === 0
        ? { status: 'empty' }
        : ready(alignSeries(results.map((r) => r.data!.data)));
  return (
    <Card as="section" aria-label="Comparison">
      <div className="isa-card__header">
        <span className="micro">Compared, indexed to 100 · {range}</span>
        <SegmentedControl
          label="Comparison range"
          options={RANGES}
          value={range}
          onChange={(r) => setFilters({ range: r })}
        />
      </div>
      <div className="isa-chart__isolate" role="group" aria-labelledby="compare-label">
        <span id="compare-label" className="caption">
          Compare up to {MAX_SERIES_PER_CHART}:
        </span>
        {byWeight.map((t) => (
          <Chip
            key={t}
            pressed={chosen.includes(t)}
            disabled={!chosen.includes(t) && chosen.length >= MAX_SERIES_PER_CHART}
            onPressedChange={() => toggle(t)}
          >
            {t}
          </Chip>
        ))}
      </div>
      <ChartFrame state={state} height={300} emptyTitle="Choose up to four holdings to compare">
        {(series, size) => <IndexedChart series={series} {...size} />}
      </ChartFrame>
    </Card>
  );
}

/** Trims every series to the dates they all share, so each starts at 100 on the same day. */
function alignSeries(details: HoldingDetailData[]): IndexedSeries[] {
  const sets = details.map((d) => new Set(d.prices.map((p) => p.date)));
  const common = (d: HoldingDetailData) => d.prices.filter((p) => sets.every((s) => s.has(p.date)));
  return details.map((d) => ({
    key: d.instrument.ticker,
    label: d.instrument.ticker,
    points: common(d).map((p) => ({ date: p.date, close: p.closeGbp })),
  }));
}
