import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Card } from '../components/Card';
import { DataTable, type Column, type SortDir } from '../components/DataTable';
import { EmptyState, ErrorState, Skeleton } from '../components/States';
import { formatGbpSummary } from '../format';
import { StateView, empty, failed, loading, ready, type DataState } from '../state';
import { holdings } from './fixtures';

const meta: Meta = {
  title: 'Components/DataTable',
  decorators: [(Story) => <div style={{ maxWidth: '44rem' }}>{Story()}</div>],
};
export default meta;

type Row = (typeof holdings)[number];
const COLUMNS: Column<Row>[] = [
  { key: 'ticker', header: 'Holding', render: (r) => r.ticker, sortValue: (r) => r.ticker },
  {
    key: 'value',
    header: 'Value',
    align: 'right',
    render: (r) => formatGbpSummary(r.value),
    sortValue: (r) => r.value,
  },
  {
    key: 'change',
    header: 'Change',
    align: 'right',
    render: (r) => `${(r.change * 100).toFixed(2)}%`,
    sortValue: (r) => r.change,
  },
];

/** Right-aligned tabular numbers, sortable headers that report aria-sort, a sticky header. Sort state is the caller's. */
function Table({ state }: { state: DataState<Row[]> }) {
  const [sort, setSort] = useState<{ key: string; dir: SortDir }>({ key: 'value', dir: 'desc' });
  return (
    <Card as="section" aria-label="Holdings">
      <StateView
        state={state}
        loading={() => <Skeleton height="var(--h-row-compact)" />}
        empty={() => <EmptyState title="No holdings yet" />}
        error={(m) => <ErrorState message={m} />}
      >
        {(rows) => (
          <DataTable
            caption="Holdings by value"
            columns={COLUMNS}
            rows={rows}
            rowKey={(r) => r.ticker}
            sort={sort}
            onSort={(key, dir) => setSort({ key, dir })}
          />
        )}
      </StateView>
    </Card>
  );
}

export const Loading: StoryObj = { render: () => <Table state={loading} /> };
export const Empty: StoryObj = { render: () => <Table state={empty} /> };
export const Error: StoryObj = { render: () => <Table state={failed('The holdings could not be loaded.')} /> };
export const Ready: StoryObj = { render: () => <Table state={ready(holdings)} /> };
