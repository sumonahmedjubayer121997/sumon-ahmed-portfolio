import { drawdowns, isPriceRange, PRICE_RANGES, type HoldingDetailData, type PriceRange } from '@isa/domain';
import {
  Badge,
  Card,
  DataTable,
  DeltaPill,
  directionOf,
  EmptyState,
  ErrorState,
  formatGbpDetail,
  formatPctAbs,
  Grid,
  SegmentedControl,
  Skeleton,
  ChartFrame,
  CrosshairProvider,
  PriceChart,
  PriceLegend,
  RangeBrush,
  ready,
  StateView,
  UnderwaterChart,
  type DataState,
} from '@isa/ui';
import { Link, useParams } from 'react-router';
import { ApiRequestError } from '../api/client';
import { useHolding } from '../api/queries';
import { useFilters } from '../lib/filters';
import { fmtDate, fmtNumber, fmtPct, fmtPp, fmtPrice, fmtSignedPct } from '../lib/format';
import { toState } from '../lib/state';
import { CardBoundary } from '../shell/CardBoundary';

const RANGE_OPTIONS = PRICE_RANGES.map((r) => ({ value: r, label: r }));

/** "What is this position, and what changed?" No analyst ratings, news or sentiment: a review, not browsing. */
export default function HoldingDetail() {
  const ticker = decodeURIComponent(useParams().ticker ?? '');
  const [filters, setFilters] = useFilters();
  const range: PriceRange = isPriceRange(filters.range) ? filters.range : '1Y';
  const query = useHolding(ticker, range);

  if (query.error instanceof ApiRequestError && query.error.code === 'NOT_FOUND') {
    return (
      <Card>
        <EmptyState title={`No instrument called ${ticker}`}>
          <Link className="isa-link" to="/holdings">
            Back to holdings
          </Link>
        </EmptyState>
      </Card>
    );
  }
  const state = toState(
    query,
    (d) => d,
    () => false,
  );
  const d = query.data?.data;
  const prices = d?.prices ?? [];
  const first = prices[0];
  const last = prices.at(-1);
  const change = first && last ? last.close / first.close - 1 : null;

  return (
    <>
      <header className="isa-screen-head">
        <div className="isa-screen-head__text">
          <span className="micro">{d ? `${d.instrument.ticker} · ${d.instrument.currency}` : ticker}</span>
          <h1 className="display">{d?.instrument.name ?? ticker}</h1>
          <p className="caption">
            {last ? (
              <>
                <span className="figure">{fmtPrice(last.close, d!.instrument.currency)}</span> on {fmtDate(last.date)}{' '}
                {change !== null && (
                  <>
                    <DeltaPill direction={directionOf(change)} value={formatPctAbs(change)} /> over{' '}
                    {range === 'ALL' ? 'the time held' : range}
                  </>
                )}
              </>
            ) : (
              'What is this position, and what changed?'
            )}
          </p>
        </div>
        <SegmentedControl
          label="Price range"
          options={RANGE_OPTIONS}
          value={range}
          onChange={(r) => setFilters({ range: r })}
        />
      </header>

      <div className="isa-section">
        <CardBoundary label="Price">
          <PriceCard state={state} range={range} />
        </CardBoundary>
      </div>

      <div className="isa-section">
        <Grid>
          <CardBoundary label="Position">
            <PositionCard state={state} />
          </CardBoundary>
          <CardBoundary label="Policy and risk">
            <PolicyCard state={state} />
          </CardBoundary>
        </Grid>
      </div>

      <div className="isa-section">
        <Grid>
          <CardBoundary label="Position history">
            <HistoryCard state={state} />
          </CardBoundary>
          <CardBoundary label="Events">
            <EventsCard state={state} />
          </CardBoundary>
        </Grid>
      </div>
    </>
  );
}

type S = DataState<HoldingDetailData>;
const loadingRows = () => (
  <div aria-busy="true" className="isa-stack">
    <Skeleton height="var(--s-5)" width="60%" />
    <Skeleton height="var(--s-5)" width="80%" />
    <Skeleton height="var(--s-5)" width="40%" />
  </div>
);

function PriceCard({ state, range }: { state: S; range: PriceRange }) {
  const [filters, setFilters] = useFilters();
  return (
    <Card as="section" aria-label="Price">
      <span className="micro">
        Price · {range}
        {filters.from && filters.to ? ` · zoomed to ${fmtDate(filters.from)} – ${fmtDate(filters.to)}` : ''}
      </span>
      <StateView
        state={state}
        loading={() => <Skeleton height="var(--s-9)" />}
        empty={() => <EmptyState title="No prices yet" />}
        error={(m) => <ErrorState message={m} />}
      >
        {(d) => {
          if (d.prices.length < 2) return <EmptyState title="Not enough prices in this range to draw" />;
          const cur = d.instrument.currency;
          const fmt = (v: number) => fmtPrice(v, cur);
          // The brushed window lives in the URL; the context chart always shows the whole loaded range.
          const zoomed =
            filters.from && filters.to
              ? d.prices.filter((p) => p.date >= filters.from! && p.date <= filters.to!)
              : d.prices;
          const shown = zoomed.length >= 2 ? zoomed : d.prices;
          const dd = drawdowns(shown.map((p) => p.close));
          const under = shown.map((p, i) => ({ date: p.date, drawdown: dd[i]! }));
          return (
            <CrosshairProvider>
              <PriceLegend />
              <ChartFrame
                state={ready(shown)}
                height={260}
                table={(rows) => (
                  <DataTable
                    caption={`${d.instrument.ticker} closing prices`}
                    columns={[
                      { key: 'date', header: 'Date', render: (r) => fmtDate(r.date) },
                      { key: 'close', header: 'Close', align: 'right', render: (r) => fmtPrice(r.close, cur) },
                      { key: 'sma50', header: '50-day avg', align: 'right', render: (r) => fmtPrice(r.sma50, cur) },
                      { key: 'sma200', header: '200-day avg', align: 'right', render: (r) => fmtPrice(r.sma200, cur) },
                      { key: 'gbp', header: 'In pounds', align: 'right', render: (r) => formatGbpDetail(r.closeGbp) },
                    ]}
                    rows={[...rows].reverse()}
                    rowKey={(r) => r.date}
                  />
                )}
              >
                {(rows, size) => <PriceChart points={rows} format={fmt} name={d.instrument.name} {...size} />}
              </ChartFrame>
              <span className="micro">Whole range</span>
              <ChartFrame state={ready(d.prices)} height={48}>
                {(rows, size) => (
                  <RangeBrush
                    points={rows.map((p) => ({ date: p.date, value: p.close }))}
                    width={size.width}
                    marginLeft={48}
                    value={filters.from && filters.to ? { from: filters.from, to: filters.to } : null}
                    onChange={(r) => setFilters({ from: r?.from, to: r?.to })}
                  />
                )}
              </ChartFrame>
              <p className="caption">Drag across the strip above to zoom; click it to reset.</p>
              <span className="micro">Below its running peak</span>
              <ChartFrame state={ready(under)} height={130}>
                {(rows, size) => (
                  <UnderwaterChart points={rows} label={`${d.instrument.ticker} in this range`} {...size} />
                )}
              </ChartFrame>
            </CrosshairProvider>
          );
        }}
      </StateView>
    </Card>
  );
}

function PositionCard({ state }: { state: S }) {
  return (
    <Card as="section" aria-label="Position">
      <span className="micro">Your position</span>
      <StateView
        state={state}
        loading={loadingRows}
        empty={() => <EmptyState title="Not held" />}
        error={(m) => <ErrorState message={m} />}
      >
        {(d) => {
          const h = d.position;
          if (!h) return <EmptyState title="Not currently held">This instrument is watched or was sold.</EmptyState>;
          const nativeGain = (h.currentPrice - h.avgPrice) * h.quantity;
          return (
            <dl className="isa-kv">
              <dt>Quantity</dt>
              <dd>{fmtNumber(h.quantity, 4)}</dd>
              <dt>Average price</dt>
              <dd>{fmtPrice(h.avgPrice, h.currency)}</dd>
              <dt>Book cost</dt>
              <dd>{formatGbpDetail(h.costGbp)}</dd>
              <dt>Value</dt>
              <dd>{formatGbpDetail(h.valueGbp)}</dd>
              <dt>Unrealised, in pounds</dt>
              <dd>
                {formatGbpDetail(h.unrealisedGbp)} ({fmtSignedPct(h.unrealisedPct)})
              </dd>
              <dt>Unrealised, in {h.currency === 'GBX' ? 'pence' : h.currency}</dt>
              <dd>{fmtPrice(nativeGain, h.currency)}</dd>
              <dt>Held since</dt>
              <dd>{d.heldSince ? fmtDate(d.heldSince) : '—'}</dd>
            </dl>
          );
        }}
      </StateView>
    </Card>
  );
}

function PolicyCard({ state }: { state: S }) {
  return (
    <Card as="section" aria-label="Policy and risk">
      <span className="micro">Policy and risk</span>
      <StateView
        state={state}
        loading={loadingRows}
        empty={() => <EmptyState title="Not held" />}
        error={(m) => <ErrorState message={m} />}
      >
        {(d) => {
          const h = d.position;
          if (!h) return <EmptyState title="Not part of the portfolio" />;
          return (
            <>
              <span>
                {h.withinBand === null ? (
                  <Badge>No target</Badge>
                ) : h.withinBand ? (
                  <Badge>Within band</Badge>
                ) : (
                  <Badge tone="warn">Outside band</Badge>
                )}{' '}
                {h.isCore ? <Badge>Core</Badge> : <Badge>Satellite</Badge>}
              </span>
              <dl className="isa-kv">
                <dt>Weight</dt>
                <dd>{fmtPct(h.weight)}</dd>
                <dt>Weight at cost</dt>
                <dd>{fmtPct(h.weightAtCost)}</dd>
                <dt>Target</dt>
                <dd>{fmtPct(h.target)}</dd>
                <dt>Drift</dt>
                <dd>{fmtPp(h.drift)}</dd>
                <dt>Volatility (annual)</dt>
                <dd>{fmtPct(h.volAnnualised)}</dd>
                <dt>Share of portfolio risk</dt>
                <dd>{fmtPct(h.riskShare)}</dd>
              </dl>
            </>
          );
        }}
      </StateView>
    </Card>
  );
}

function HistoryCard({ state }: { state: S }) {
  return (
    <Card as="section" aria-label="Position history">
      <span className="micro">Position history</span>
      <StateView
        state={state}
        loading={loadingRows}
        empty={() => <EmptyState title="No history" />}
        error={(m) => <ErrorState message={m} />}
      >
        {(d) =>
          d.positionHistory.length === 0 ? (
            <EmptyState title="Never held" />
          ) : (
            <DataTable
              caption="Quantity held at the end of each day"
              columns={[
                { key: 'date', header: 'Date', render: (r) => fmtDate(r.date) },
                { key: 'qty', header: 'Quantity', align: 'right', render: (r) => fmtNumber(r.quantity, 4) },
              ]}
              rows={[...d.positionHistory].reverse()}
              rowKey={(r) => r.date}
            />
          )
        }
      </StateView>
    </Card>
  );
}

function EventsCard({ state }: { state: S }) {
  return (
    <Card as="section" aria-label="Events">
      <span className="micro">Events</span>
      <StateView
        state={state}
        loading={loadingRows}
        empty={() => <EmptyState title="No events" />}
        error={(m) => <ErrorState message={m} />}
      >
        {(d) =>
          d.events.length === 0 ? (
            <EmptyState title="No filings or journal entries yet" />
          ) : (
            <ul className="isa-list">
              {d.events.map((e, i) => (
                <li key={`${e.date}:${i}`}>
                  <span className="figure isa-upcoming__date">{fmtDate(e.date)}</span>
                  <Badge>{e.kind === 'filing' ? 'Filing' : 'Journal'}</Badge>
                  <span className="body">
                    {e.url ? (
                      <a className="isa-link" href={e.url} rel="noreferrer" target="_blank">
                        {e.label}
                      </a>
                    ) : (
                      e.label
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )
        }
      </StateView>
    </Card>
  );
}
