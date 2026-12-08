import type { Meta, StoryObj } from '@storybook/react-vite';
import { Card } from '../components/Card';
import { EmptyState, ErrorState, Skeleton } from '../components/States';

const meta: Meta = {
  title: 'Components/States',
  decorators: [(Story) => <div style={{ maxWidth: '22rem' }}>{Story()}</div>],
};
export default meta;

/** Empty and error side by side: they must not look alike. */
export const EmptyAndError: StoryObj = {
  render: () => (
    <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
      <Card size="stat">
        <span className="micro">Watchlist</span>
        <EmptyState title="Nothing on the watchlist">Add an instrument to track its maximum buy price.</EmptyState>
      </Card>
      <Card size="stat">
        <span className="micro">Watchlist</span>
        <ErrorState message="The latest prices could not be loaded." />
      </Card>
    </div>
  ),
};

export const Skeletons: StoryObj = {
  render: () => (
    <Card size="stat" aria-busy="true">
      <Skeleton height="var(--s-3)" width="40%" />
      <Skeleton height="var(--s-6)" width="60%" />
      <Skeleton height="var(--s-6)" width="var(--s-9)" radius="var(--r-pill)" />
    </Card>
  ),
};
