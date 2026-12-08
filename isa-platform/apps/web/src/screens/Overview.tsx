import type { OverviewData } from '@isa/domain';
import {
  Card,
  DeltaPill,
  directionOf,
  EmptyState,
  ErrorState,
  formatGbpSummary,
  formatPctAbs,
  Grid,
  Section,
  Skeleton,
  Sparkline,
  StateView,
  StatTile,
  StatusDot,
  type DataState,
} from '@isa/ui';
import { Link } from 'react-router';
import { useOverview } from '../api/queries';
import { fmtDate, fmtDateTime, fmtPct } from '../lib/format';
import { toState } from '../lib/state';
import { CardBoundary } from '../shell/CardBoundary';

/**
 * "Am I inside my policy?" A verdict, not a summary (guide chapter 18): the answer first, in one large line;
 * each breach as a sentence (absent, not empty, when there are none); portfolio value second; holdings with
 * sparklines; what is scheduled this week.
 */
export function Overview() {
  const query = useOverview();
  const meta = query.data?.meta;
  return (
    <>
      <CardBoundary label="Policy verdict">
        <Verdict
          state={toState(
            query,
            (d) => d,
            (d) => d.value === null,
          )}
          asOf={meta?.asOf ?? null}
        />
      </CardBoundary>

      {query.data && query.data.data.breaches.length > 0 && (
        <CardBoundary label="Breaches">
          <Section label="What is outside policy">
            <Card as="section" aria-label="Breaches">
              <ul className="isa-list">
                {query.data.data.breaches.map((b) => (
                  <li key={`${b.rule}:${b.subject}`}>
                    <span className="body">{b.message}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </Section>
        </CardBoundary>
      )}

      <Section label="Portfolio">
        <Grid>
          <CardBoundary label="Portfolio value">
            <ValueTile query={query} />
          </CardBoundary>
          <CardBoundary label="Cash">
            <StatTile
              label="Cash"
              emptyText="Nothing collected yet"
              state={mapReady(
                toState(
                  query,
                  (d) => d.value,
                  (v) => v === null || v.cashGbp === null,
                ),
                (v) => ({ value: formatGbpSummary(v!.cashGbp!) }),
              )}
            />
          </CardBoundary>
        </Grid>
      </Section>

      <Section label="Holdings">
        <CardBoundary label="Holdings">
          <HoldingsList
            state={toState(
              query,
              (d) => d.holdings,
              (h) => h.length === 0,
            )}
          />
        </CardBoundary>
      </Section>

      <Section label="Next seven days">
        <CardBoundary label="Upcoming">
          <Upcoming
            state={toState(
              query,
              (d) => d.upcoming,
              () => false,
            )}
          />
        </CardBoundary>
      </Section>
    </>
  );
}

function Verdict({
  state,
  asOf,
}: {
  state: ReturnType<typeof toState<OverviewData, OverviewData>>;
  asOf: string | null;
}) {
  return (
    <section aria-label="Policy verdict" className="isa-verdict">
      <span className="micro">Am I inside my policy?</span>
      <StateView
        state={state}
        loading={() => <Skeleton height="var(--size-hero)" width="60%" />}
        empty={() => <h1 className="hero">No data yet</h1>}
        error={(m) => <ErrorState title="The verdict could not be loaded" message={m} />}
      >
        {(d) => {
          const v = d.verdict;
          const text =
            v.inPolicy === null
              ? 'No policy set'
              : v.inPolicy
                ? 'In policy'
                : `${v.breachCount} breach${v.breachCount === 1 ? '' : 'es'}`;
          return (
            <>
              <h1 className="hero">{text}</h1>
              <p className="caption">
                {v.inPolicy === null ? (
                  <>
                    Write a policy in{' '}
                    <Link className="isa-link" to="/settings">
                      Settings
                    </Link>{' '}
                    to get a verdict.
                  </>
                ) : (
                  <>
                    <StatusDot
                      tone={v.inPolicy ? 'neutral' : 'warn'}
                      label={v.inPolicy ? 'Every limit holds' : 'Action needed'}
                    />{' '}
                    · policy in force since {v.policyEffectiveFrom ? fmtDate(v.policyEffectiveFrom) : '—'}
                  </>
                )}
                {asOf && <> · data as of {fmtDateTime(asOf)}</>}
              </p>
            </>
          );
        }}
      </StateView>
    </section>
  );
}

/** Maps the data of a ready state, passing the other three states through unchanged. */
function mapReady<A, B>(state: DataState<A>, f: (a: A) => B): DataState<B> {
  return state.status === 'ready' ? { status: 'ready', data: f(state.data) } : state;
}

/** Portfolio value as a secondary figure, always with the period its change covers. */
function ValueTile({ query }: { query: ReturnType<typeof useOverview> }) {
  const state = mapReady(
    toState(
      query,
      (d) => d.value,
      (v) => v === null,
    ),
    (v) => ({
      value: formatGbpSummary(v!.totalGbp),
      ...(v!.changeGbp !== null && v!.changePct !== null && v!.changeSince
        ? {
            delta: {
              direction: directionOf(v!.changeGbp),
              value: formatPctAbs(v!.changePct),
              period: `since ${fmtDate(v!.changeSince)}`,
            },
          }
        : {}),
    }),
  );
  return <StatTile label="Portfolio value" state={state} emptyText="Nothing collected yet" />;
}

/**
 * The ten largest; the rest are one link away. The overview is read in ten seconds, and the binding limit as a
 * portfolio grows is attention, not servers (guide chapter 35): at fifty holdings this list was a page of scrolling.
 */
const OVERVIEW_ROWS = 10;

function HoldingsList({ state }: { state: ReturnType<typeof toState<OverviewData, OverviewData['holdings']>> }) {
  return (
    <Card as="section" aria-label="Holdings by value, with the last 30 days">
      <StateView
        state={state}
        loading={() => (
          <div aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="isa-holding-row">
                <Skeleton height="var(--s-5)" width="70%" />
                <Skeleton height="var(--h-sparkline)" />
                <Skeleton height="var(--s-5)" width="var(--s-9)" />
              </div>
            ))}
          </div>
        )}
        empty={() => <EmptyState title="No holdings yet">Positions appear after the first collection.</EmptyState>}
        error={(m) => <ErrorState message={m} />}
      >
        {(all) => (
          <>
            <ul className="isa-list">
              {all.slice(0, OVERVIEW_ROWS).map((h) => {
                const first = h.sparkline[0];
                const last = h.sparkline.at(-1);
                const change = first && last ? last / first - 1 : 0;
                return (
                  <li key={h.instrumentId} className="isa-holding-row">
                    <span className="isa-holding-row__name">
                      <Link
                        to={`/holdings/${encodeURIComponent(h.ticker)}`}
                        className="card-title isa-holding-row__link"
                      >
                        {h.ticker}
                      </Link>
                      <span className="caption tabular">
                        {/* Never break a figure; the line may wrap between the two figures on a narrow phone. */}
                        <span className="isa-nowrap">{formatGbpSummary(h.valueGbp)}</span> ·{' '}
                        <span className="isa-nowrap">{fmtPct(h.weight)}</span>
                      </span>
                    </span>
                    <Sparkline values={h.sparkline} />
                    <span className="isa-holding-row__delta">
                      <DeltaPill direction={directionOf(change)} value={formatPctAbs(change)} />
                      <span className="caption">30 days</span>
                    </span>
                  </li>
                );
              })}
            </ul>
            {all.length > OVERVIEW_ROWS && (
              <p className="caption isa-list__more">
                The {OVERVIEW_ROWS} largest of {all.length}.{' '}
                <Link className="isa-link" to="/holdings">
                  All {all.length} holdings
                </Link>
              </p>
            )}
          </>
        )}
      </StateView>
    </Card>
  );
}

function Upcoming({ state }: { state: ReturnType<typeof toState<OverviewData, OverviewData['upcoming']>> }) {
  return (
    <Card as="section" aria-label="Upcoming">
      <StateView
        state={state}
        loading={() => <Skeleton height="var(--s-5)" width="50%" />}
        empty={() => <EmptyState title="Nothing scheduled" />}
        error={(m) => <ErrorState message={m} />}
      >
        {(items) =>
          items.length === 0 ? (
            <EmptyState title="Nothing scheduled in the next seven days" />
          ) : (
            <ul className="isa-list">
              {items.map((u) => (
                <li key={`${u.date}:${u.label}`}>
                  <span className="figure isa-upcoming__date">{fmtDate(u.date)}</span>
                  <Link className="isa-link" to="/journal">
                    {u.label}
                  </Link>
                </li>
              ))}
            </ul>
          )
        }
      </StateView>
    </Card>
  );
}
