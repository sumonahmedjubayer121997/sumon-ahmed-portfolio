import type { Meta, StoryObj } from '@storybook/react-vite';
import { Badge } from '../components/Badge';
import { Card } from '../components/Card';
import { Grid, Section, Shell } from '../components/Layout';
import { StatTile } from '../components/StatTile';
import { loading, ready } from '../state';

const meta: Meta = { title: 'Layout/Page shell', parameters: { layout: 'fullscreen' } };
export default meta;

const NAV = [
  { label: 'Overview', href: '#overview', current: true },
  { label: 'Holdings', href: '#holdings' },
  { label: 'Allocation', href: '#allocation' },
  { label: 'Risk', href: '#risk' },
  { label: 'Journal', href: '#journal' },
];

function Page({ isLoading }: { isLoading: boolean }) {
  const s = <T,>(v: T) => (isLoading ? loading : ready(v));
  return (
    <Shell brand="ISA" nav={NAV}>
      <h1 className="display" style={{ marginBottom: 'var(--s-6)' }}>
        Portfolio health
      </h1>
      <Section label="Summary">
        <Grid>
          <StatTile
            label="Portfolio value"
            state={s({ value: '£96,840', delta: { direction: 'up', value: '1.24%', period: 'since yesterday' } })}
          />
          <StatTile label="A bad month costs" state={s({ value: '£5,559' })} />
          <StatTile label="Effective holdings" state={s({ value: '3.6' })} />
        </Grid>
      </Section>
      <Section label="Policy">
        <Card>
          <span className="card-title">Allocation</span>
          <span>
            <Badge tone="warn">2 breaches</Badge>
          </span>
        </Card>
      </Section>
    </Shell>
  );
}

/** Switch between these two: nothing may move. Every async container reserves its final size. */
export const Loaded: StoryObj = { render: () => <Page isLoading={false} /> };
export const Loading: StoryObj = { render: () => <Page isLoading /> };
