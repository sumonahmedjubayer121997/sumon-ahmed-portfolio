import type { DataState } from '../state';
import { StateView } from '../state';
import { Card } from './Card';
import { DeltaPill, type Direction } from './Pill';
import { EmptyState, ErrorState, Skeleton } from './States';

export interface StatValue {
  value: string;
  /** A change with no stated window is not information, so a delta cannot exist without its period. */
  delta?: { direction: Direction; value: string; period: string };
}

export interface StatTileProps {
  label: string;
  state: DataState<StatValue>;
  emptyText?: string;
}

/** The most-repeated unit: a micro-label, one figure, an optional delta with its period. Fixed height. */
export function StatTile({ label, state, emptyText = 'No data yet' }: StatTileProps) {
  return (
    <Card size="stat" as="section" aria-label={label} aria-busy={state.status === 'loading' || undefined}>
      <span className="micro">{label}</span>
      <StateView
        state={state}
        loading={() => (
          <>
            <Skeleton height="var(--s-6)" width="60%" />
            <span className="isa-stat__foot">
              <Skeleton height="var(--s-6)" width="var(--s-9)" radius="var(--r-pill)" />
            </span>
          </>
        )}
        empty={() => <EmptyState title={emptyText} />}
        error={(message) => <ErrorState message={message} />}
      >
        {(data) => (
          <>
            <span className="isa-stat__value">{data.value}</span>
            {data.delta && (
              <span className="isa-stat__foot">
                <DeltaPill direction={data.delta.direction} value={data.delta.value} />
                <span className="caption">{data.delta.period}</span>
              </span>
            )}
          </>
        )}
      </StateView>
    </Card>
  );
}
