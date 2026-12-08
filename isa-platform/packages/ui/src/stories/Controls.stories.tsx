import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../components/Button';
import { Chip, SegmentedControl, Tabs, Tooltip } from '../components/Controls';

const meta: Meta = { title: 'Components/Controls' };
export default meta;

const RANGES = [
  { value: '1M', label: '1M' },
  { value: '3M', label: '3M' },
  { value: '6M', label: '6M' },
  { value: '1Y', label: '1Y' },
  { value: 'MAX', label: 'ALL' },
] as const;

export const RangeSelector: StoryObj = {
  render: function Render() {
    const [range, setRange] = useState<(typeof RANGES)[number]['value']>('1Y');
    return (
      <div style={{ display: 'grid', gap: 'var(--s-3)', justifyItems: 'start' }}>
        <SegmentedControl label="Price range" options={RANGES} value={range} onChange={setRange} />
        <span className="caption">Showing {range}</span>
      </div>
    );
  },
};

export const TabsInAView: StoryObj = {
  render: () => (
    <Tabs
      label="Holding detail"
      tabs={[
        { value: 'position', label: 'Position', content: <p className="body">Quantity, cost, value and weight.</p> },
        { value: 'policy', label: 'Policy', content: <p className="body">Weight against caps and target.</p> },
        { value: 'events', label: 'Events', content: <p className="body">Filings and journal entries.</p> },
      ]}
    />
  ),
};

export const Chips: StoryObj = {
  render: function Render() {
    const [on, setOn] = useState<Record<string, boolean>>({ Core: true, Satellites: false });
    return (
      <div style={{ display: 'flex', gap: 'var(--s-2)' }}>
        {Object.keys(on).map((k) => (
          <Chip key={k} pressed={on[k]!} onPressedChange={(p) => setOn((s) => ({ ...s, [k]: p }))}>
            {k}
          </Chip>
        ))}
      </div>
    );
  },
};

export const Buttons: StoryObj = {
  render: () => (
    <div style={{ display: 'flex', gap: 'var(--s-3)', flexWrap: 'wrap' }}>
      <Button variant="primary">Record decision</Button>
      <Button>Export</Button>
      <Button variant="ghost">Cancel</Button>
      <Button disabled>Unavailable</Button>
    </div>
  ),
};

export const ShortenedFigureWithTooltip: StoryObj = {
  render: () => (
    <Tooltip content="£56,860.00">
      <button type="button" className="isa-button isa-button--ghost figure">
        £56.9K
      </button>
    </Tooltip>
  ),
};
