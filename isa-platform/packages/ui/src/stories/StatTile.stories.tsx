import type { Meta, StoryObj } from '@storybook/react-vite';
import { StatTile } from '../components/StatTile';
import { empty, failed, loading, ready } from '../state';

const meta: Meta<typeof StatTile> = {
  title: 'Components/StatTile',
  component: StatTile,
  args: { label: 'Portfolio value' },
  decorators: [(Story) => <div style={{ maxWidth: '22rem' }}>{Story()}</div>],
};
export default meta;
type Story = StoryObj<typeof StatTile>;

export const Loading: Story = { args: { state: loading } };
export const Empty: Story = { args: { state: empty, emptyText: 'Nothing collected yet' } };
export const Error: Story = { args: { state: failed('The database cannot be reached.') } };
export const Ready: Story = {
  args: { state: ready({ value: '£96,840', delta: { direction: 'up', value: '1.24%', period: 'since yesterday' } }) },
};
export const ReadyFalling: Story = {
  args: {
    label: 'Expected shortfall',
    state: ready({ value: '£5,559', delta: { direction: 'down', value: '£212', period: 'since last week' } }),
  },
};
export const ReadyWithoutDelta: Story = { args: { label: 'Effective holdings', state: ready({ value: '3.6' }) } };
