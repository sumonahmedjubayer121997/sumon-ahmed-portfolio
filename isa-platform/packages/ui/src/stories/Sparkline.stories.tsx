import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card } from '../components/Card';
import { DeltaPill, directionOf } from '../components/Pill';
import { Sparkline } from '../components/Sparkline';
import { EmptyState, ErrorState, Skeleton } from '../components/States';
import { formatGbpSummary, formatPctAbs } from '../format';
import { StateView, empty, failed, loading, ready, type DataState } from '../state';
import { holdings, walk } from './fixtures';

const meta: Meta<typeof Sparkline> = {
  title: 'Components/Sparkline',
  component: Sparkline,
  decorators: [(Story) => <div style={{ maxWidth: '20rem' }}>{Story()}</div>],
};
export default meta;
type Story = StoryObj<typeof Sparkline>;

export const Rising: Story = { args: { values: walk(3, 30, 0.004), label: 'Up over 30 days' } };
export const Falling: Story = { args: { values: walk(11, 30, -0.004), label: 'Down over 30 days' } };
export const Flat: Story = { args: { values: Array(30).fill(100), label: 'Unchanged over 30 days' } };

type Row = (typeof holdings)[number];

/** The sparkline as a list unit: every row carries its own. Comfortable density, fixed row height. */
function HoldingsList({ state }: { state: DataState<Row[]> }) {
  const rowStyle = {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 5rem) auto',
    alignItems: 'center',
    gap: 'var(--s-3)',
    height: 'var(--h-row-comfortable)',
  } as const;
  return (
    <Card as="section" aria-label="Holdings" style={{ height: 'calc(var(--h-row-comfortable) * 4 + var(--s-9))' }}>
      <span className="micro">Holdings</span>
      <StateView
        state={state}
        loading={() => (
          <div aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={rowStyle}>
                <Skeleton height="var(--s-5)" width="70%" />
                <Skeleton height="var(--h-sparkline)" />
                <Skeleton height="var(--s-6)" width="var(--s-9)" radius="var(--r-pill)" />
              </div>
            ))}
          </div>
        )}
        empty={() => <EmptyState title="No holdings yet">Positions appear after the first collection.</EmptyState>}
        error={(m) => <ErrorState message={m} />}
      >
        {(rows) => (
          <div>
            {rows.map((h) => (
              <div key={h.ticker} style={rowStyle}>
                <span style={{ minWidth: 0 }}>
                  <span className="card-title" style={{ display: 'block' }}>
                    {h.ticker}
                  </span>
                  <span className="caption figure">{formatGbpSummary(h.value)}</span>
                </span>
                <Sparkline values={h.prices} />
                <DeltaPill direction={directionOf(h.change)} value={formatPctAbs(h.change)} />
              </div>
            ))}
          </div>
        )}
      </StateView>
    </Card>
  );
}

export const InListLoading: StoryObj = { render: () => <HoldingsList state={loading} /> };
export const InListEmpty: StoryObj = { render: () => <HoldingsList state={empty} /> };
export const InListError: StoryObj = { render: () => <HoldingsList state={failed('Prices are unavailable.')} /> };
export const InListReady: StoryObj = { render: () => <HoldingsList state={ready(holdings)} /> };
