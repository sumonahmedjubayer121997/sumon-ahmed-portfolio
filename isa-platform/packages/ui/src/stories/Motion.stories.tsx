import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Disclosure } from '../components/Disclosure';
import { HeroFigure } from '../components/HeroFigure';
import { formatGbpSummary } from '../format';

const meta: Meta = { title: 'Motion', parameters: { layout: 'padded' } };
export default meta;

/** Animates between states, never on arrival. "Refresh, no change" must not move anything. */
export const AnimatedHeroFigure: StoryObj = {
  render: function Render() {
    const [value, setValue] = useState(96_840);
    return (
      <Card style={{ maxWidth: '26rem' }}>
        <span className="micro">Portfolio value</span>
        <HeroFigure value={value} format={formatGbpSummary} label="Portfolio value" />
        <div style={{ display: 'flex', gap: 'var(--s-2)', flexWrap: 'wrap' }}>
          <Button onClick={() => setValue((v) => v + 1_204)}>Value rises</Button>
          <Button onClick={() => setValue((v) => v - 2_315)}>Value falls</Button>
          <Button onClick={() => setValue((v) => v)}>Refresh, no change</Button>
        </div>
      </Card>
    );
  },
};

export const LayoutTransition: StoryObj = {
  render: () => (
    <Card style={{ maxWidth: '26rem' }}>
      <Disclosure summary="How this figure is computed">
        <p className="body measure" style={{ paddingBottom: 'var(--s-2)' }}>
          Expected shortfall is the average loss in the worst 5% of 21-trading-day periods, using today&apos;s holdings
          at today&apos;s weights through ten years of prices.
        </p>
      </Disclosure>
    </Card>
  ),
};
