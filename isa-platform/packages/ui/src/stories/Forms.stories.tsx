import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { Button } from '../components/Button';
import { Callout } from '../components/Callout';
import { Card } from '../components/Card';
import { RadioRow, SelectField, TextArea, TextField } from '../components/Form';

const meta: Meta = {
  title: 'Components/Forms',
  decorators: [(Story) => <div style={{ maxWidth: '36rem' }}>{Story()}</div>],
};
export default meta;

/** Labels, hints and errors are tied to their inputs; errors appear after a field is left, not while typing. */
export const Fields: StoryObj = {
  render: function Render() {
    const [state, setState] = useState<'1' | '2' | '3' | '4' | '5' | ''>('');
    return (
      <Card>
        <form className="isa-form" onSubmit={(e) => e.preventDefault()}>
          <div className="isa-form__row">
            <TextField label="Intrinsic value" inputMode="decimal" defaultValue="180" />
            <TextField
              label="Margin of safety (%)"
              inputMode="decimal"
              defaultValue="95"
              error="A margin of safety above 90% leaves no price to buy at"
            />
          </div>
          <SelectField label="Instrument" hint="Required for a buy or a sale">
            <option>Choose an instrument</option>
            <option>VWRL</option>
          </SelectField>
          <TextArea label="Thesis" hint="In three sentences" />
          <RadioRow
            label="Emotional state"
            hint="1 is calm, 5 is agitated"
            name="emotional"
            options={['1', '2', '3', '4', '5'].map((v) => ({ value: v as '1', label: v }))}
            value={state}
            onChange={setState}
          />
          <div className="isa-form__actions">
            <Button variant="primary" type="submit">
              Review entry
            </Button>
          </div>
        </form>
      </Card>
    );
  },
};

export const Callouts: StoryObj = {
  render: () => (
    <div style={{ display: 'grid', gap: 'var(--s-3)' }}>
      <Callout tone="warn" title="This data is out of date">
        The latest collection is from 7 Dec, 16:37, and a scheduled run is overdue.
      </Callout>
      <Callout title="A policy change takes effect on 22 Dec 2026">Until then the current policy applies.</Callout>
    </div>
  ),
};
