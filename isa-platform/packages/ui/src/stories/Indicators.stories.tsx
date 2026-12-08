import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge, StatusDot } from '../components/Badge';
import { DeltaPill } from '../components/Pill';

const meta: Meta = { title: 'Components/Pills and badges' };
export default meta;

/** Print this in greyscale: every meaning must survive, because it is carried by arrows, signs and words.
 * Green and red mean gain and loss only; a policy status such as "Within band" stays neutral or warns. */
export const Deltas: StoryObj = {
  render: () => (
    <div style={{ display: 'flex', gap: 'var(--s-3)', flexWrap: 'wrap' }}>
      <DeltaPill direction="up" value="1.24%" />
      <DeltaPill direction="down" value="0.87%" />
      <DeltaPill direction="flat" value="0.00%" />
      <DeltaPill direction="up" value="£1,204" />
    </div>
  ),
};

export const Badges: StoryObj = {
  render: () => (
    <div style={{ display: 'flex', gap: 'var(--s-3)', flexWrap: 'wrap' }}>
      <Badge>Core</Badge>
      <Badge tone="accent">Selected</Badge>
      <Badge tone="warn">2 breaches</Badge>
      <Badge>Within band</Badge>
      <Badge tone="up">Gain</Badge>
      <Badge tone="down">Loss</Badge>
    </div>
  ),
};

export const StatusDots: StoryObj = {
  render: () => (
    <div style={{ display: 'flex', gap: 'var(--s-5)', flexWrap: 'wrap' }}>
      <StatusDot label="In policy" />
      <StatusDot tone="warn" label="Review due" />
      <StatusDot tone="down" label="Breach" />
      <StatusDot tone="up" label="Up today" />
    </div>
  ),
};
