import {
  Badge,
  barsHeight,
  Callout,
  Card,
  ChartFrame,
  DataTable,
  Disclosure,
  DivergingBars,
  EmptyState,
  ErrorState,
  HEX_GRID,
  Section,
  Skeleton,
  StateView,
} from '@isa/ui';
import { Link } from 'react-router';
import { useAllocation } from '../api/queries';
import { useFilters } from '../lib/filters';
import { fmtDate, fmtPct, fmtPp } from '../lib/format';
import { toState } from '../lib/state';
import { CardBoundary } from '../shell/CardBoundary';
import { ScreenHead } from '../shell/ScreenHead';

/**
 * "Where have I drifted from target?" Drift is a policy fact, not performance, so it is never green or red:
 * outside the band is a warning, inside is neutral: one colour for every bar, with the band drawn on the chart.
 */
export function Allocation() {
  const query = useAllocation();
  const [filters, setFilters] = useFilters();
  const sort = { key: filters.sort ?? 'drift', dir: filters.dir ?? 'desc' };
  const data = query.data?.data;
  const outside = data?.byInstrument.filter((r) => r.withinBand === false).length ?? 0;
  return (
    <>
      <ScreenHead
        title="Allocation"
        question={
          data?.policy
            ? outside
              ? `${outside} holding${outside === 1 ? ' is' : 's are'} outside the ±${fmtPct(data.policy.limits.rebalanceBand)} band.`
              : `Every holding is within the ±${fmtPct(data.policy.limits.rebalanceBand)} band.`
            : 'Where have I drifted from target?'
        }
      />
      {data?.pending.map((v) => (
        <Callout key={v.id} title={`A policy change takes effect on ${fmtDate(v.effectiveFrom)}`}>
          Proposed on {fmtDate(v.proposedAt)}. Until then the current policy applies.
        </Callout>
      ))}
      {data && !data.policy && (
        <Callout title="No policy in force">
          Targets come from your policy.{' '}
          <Link className="isa-link" to="/settings">
            Write one in Settings
          </Link>
          .
        </Callout>
      )}

      <Section label="By holding">
        <CardBoundary label="Drift by holding">
          <Card as="section" aria-label="Drift by holding">
            <span className="micro">
              Drift from target
              {data?.policy ? ` · dashed lines mark the ±${fmtPct(data.policy.limits.rebalanceBand)} band` : ''}
            </span>
            <ChartFrame
              state={toState(
                query,
                (d) => d.byInstrument.filter((r) => r.drift !== null),
                (r) => r.length === 0,
              )}
              height={barsHeight(Math.max(1, data?.byInstrument.filter((r) => r.drift !== null).length ?? 3))}
              emptyTitle="No targets to drift from"
              emptyText="Set targets in Settings to see drift."
            >
              {(rows, size) => (
                <DivergingBars
                  rows={[...rows]
                    .sort((a, b) => b.drift! - a.drift!)
                    .map((r) => ({ key: r.ticker, label: r.ticker, value: r.drift! }))}
                  width={size.width}
                  band={data?.policy?.limits.rebalanceBand}
                  format={fmtPp}
                  label={`Drift from target. ${rows.filter((r) => r.withinBand === false).length} of ${rows.length} holdings are outside the band.`}
                  selected={filters.ticker}
                  onSelect={(t) => setFilters({ ticker: filters.ticker === t ? undefined : t })}
                />
              )}
            </ChartFrame>
            <Disclosure summary="View as table">
              <StateView
                state={toState(
                  query,
                  (d) => d.byInstrument,
                  (r) => r.length === 0,
                )}
                loading={() => <Skeleton height="var(--h-row-compact)" />}
                empty={() => <EmptyState title="No holdings yet" />}
                error={(m) => <ErrorState message={m} />}
              >
                {(rows) => (
                  <DataTable
                    caption="Weight against target for each holding"
                    rows={rows}
                    rowKey={(r) => String(r.instrumentId)}
                    sort={sort}
                    onSort={(key, dir) => setFilters({ sort: key, dir })}
                    columns={[
                      {
                        key: 'ticker',
                        header: 'Holding',
                        render: (r) => <Link to={`/holdings/${encodeURIComponent(r.ticker)}`}>{r.ticker}</Link>,
                        sortValue: (r) => r.ticker,
                      },
                      {
                        key: 'weight',
                        header: 'Weight',
                        align: 'right',
                        render: (r) => fmtPct(r.weight),
                        sortValue: (r) => r.weight,
                      },
                      {
                        key: 'target',
                        header: 'Target',
                        align: 'right',
                        render: (r) => fmtPct(r.target),
                        sortValue: (r) => r.target,
                      },
                      {
                        key: 'drift',
                        header: 'Drift',
                        align: 'right',
                        render: (r) => fmtPp(r.drift),
                        sortValue: (r) => (r.drift === null ? null : Math.abs(r.drift)),
                      },
                      {
                        key: 'band',
                        header: 'Band',
                        render: (r) =>
                          r.withinBand === null ? (
                            <Badge>No target</Badge>
                          ) : r.withinBand ? (
                            <Badge>Within</Badge>
                          ) : (
                            <Badge tone="warn">Outside</Badge>
                          ),
                        sortValue: (r) => (r.withinBand === null ? null : r.withinBand ? 1 : 0),
                      },
                    ]}
                  />
                )}
              </StateView>
            </Disclosure>
          </Card>
        </CardBoundary>
      </Section>

      <Section label="By theme">
        <CardBoundary label="Drift by theme">
          <Card as="section" aria-label="Drift by theme">
            <ChartFrame
              state={toState(
                query,
                (d) => d.byTheme.filter((t) => t.target !== null),
                (r) => r.length === 0,
              )}
              height={barsHeight(Math.max(1, data?.byTheme.filter((t) => t.target !== null).length ?? 3))}
              emptyTitle="No targets to drift from"
            >
              {(rows, size) => (
                <DivergingBars
                  rows={rows.map((t) => ({ key: t.theme, label: t.theme, value: t.weight - t.target! }))}
                  width={size.width}
                  format={fmtPp}
                  label="Drift from target by theme."
                />
              )}
            </ChartFrame>
            <Disclosure summary="View as table">
              <StateView
                state={toState(
                  query,
                  (d) => d.byTheme,
                  (r) => r.length === 0,
                )}
                loading={() => <Skeleton height="var(--h-row-compact)" />}
                empty={() => <EmptyState title="No themes yet" />}
                error={(m) => <ErrorState message={m} />}
              >
                {(rows) => (
                  <DataTable
                    caption="Weight against target for each theme"
                    rows={rows}
                    rowKey={(r) => r.theme}
                    columns={[
                      { key: 'theme', header: 'Theme', render: (r) => r.theme },
                      { key: 'weight', header: 'Weight', align: 'right', render: (r) => fmtPct(r.weight) },
                      { key: 'target', header: 'Target', align: 'right', render: (r) => fmtPct(r.target) },
                      {
                        key: 'drift',
                        header: 'Drift',
                        align: 'right',
                        render: (r) => fmtPp(r.target === null ? null : r.weight - r.target),
                      },
                    ]}
                  />
                )}
              </StateView>
            </Disclosure>
          </Card>
        </CardBoundary>
      </Section>

      <Section label="By domicile">
        <CardBoundary label="Exposure by domicile">
          <Card as="section" aria-label="Exposure by domicile">
            <span className="caption measure">
              Where each holding is listed or registered. A global fund registered in Ireland counts as Ireland: this is
              not look-through exposure to the companies inside it.
            </span>
            <ChartFrame
              state={toState(
                query,
                (d) => d.byDomicile,
                (r) => r.length === 0,
              )}
              height={barsHeight(Math.max(1, data?.byDomicile.length ?? 3))}
              emptyTitle="No holdings yet"
              table={(rows) => (
                <DataTable
                  caption="Share of the portfolio by domicile"
                  rows={rows}
                  rowKey={(r) => r.country}
                  columns={[
                    { key: 'country', header: 'Domicile', render: (r) => HEX_GRID[r.country]?.name ?? r.country },
                    { key: 'weight', header: 'Share', align: 'right', render: (r) => fmtPct(r.weight) },
                  ]}
                />
              )}
            >
              {(rows, size) => (
                <DivergingBars
                  rows={rows.map((r) => ({
                    key: r.country,
                    label: HEX_GRID[r.country]?.name ?? r.country,
                    value: r.weight,
                  }))}
                  width={size.width}
                  format={fmtPct}
                  label={`Share of the portfolio by domicile: ${rows.map((r) => `${HEX_GRID[r.country]?.name ?? r.country} ${fmtPct(r.weight)}`).join(', ')}.`}
                />
              )}
            </ChartFrame>
          </Card>
        </CardBoundary>
      </Section>
    </>
  );
}
