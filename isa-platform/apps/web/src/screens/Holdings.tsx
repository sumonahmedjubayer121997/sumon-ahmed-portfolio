import type { HoldingRow } from '@isa/domain';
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
} from '@isa/ui';
import { Link } from 'react-router';
import { useHoldings } from '../api/queries';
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
            empty={() => <EmptyState title="No holdings yet">Positions appear after the first collection.</EmptyState>}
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
    </>
  );
}
