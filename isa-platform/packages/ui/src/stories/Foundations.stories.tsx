import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import tokensCss from '../styles/tokens.css?raw';
import { contrast, parseTokens } from '../color';
import { SERIES_NEEDS_DIRECT_LABEL } from '../series';
import { formatGbpDetail } from '../format';

const meta: Meta = { title: 'Foundations', parameters: { layout: 'padded' } };
export default meta;

const tokens = parseTokens(tokensCss);
const GROUPS: { name: string; job: string; names: string[] }[] = [
  {
    name: 'Surface and ink',
    job: 'Structure: pages, cards, text, rules',
    names: ['bg', 'surface', 'surface-sunken', 'ink', 'ink-secondary', 'ink-tertiary', 'line'],
  },
  {
    name: 'Accent',
    job: 'Interface state only, never data',
    names: ['accent', 'accent-ink', 'accent-wash', 'on-accent', 'focus'],
  },
  {
    name: 'Semantic',
    job: 'Performance only, never chrome',
    names: ['up', 'up-wash', 'down', 'down-wash', 'warn', 'warn-wash'],
  },
  { name: 'Series', job: 'Charts only, assigned in order', names: [1, 2, 3, 4, 5, 6, 7].map((i) => `series-${i}`) },
];

function Swatches() {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const t = tokens[theme];
  return (
    <div style={{ display: 'grid', gap: 'var(--s-7)' }}>
      {GROUPS.map((g) => (
        <section key={g.name} aria-label={g.name}>
          <h2 className="section-title">{g.name}</h2>
          <p className="caption" style={{ marginBottom: 'var(--s-3)' }}>
            {g.job}
          </p>
          <div
            style={{
              display: 'grid',
              gap: 'var(--s-3)',
              gridTemplateColumns: 'repeat(auto-fill, minmax(var(--grid-min), 1fr))',
            }}
          >
            {g.names.map((name) => {
              const slot = name.startsWith('series-') ? Number(name.slice(7)) : 0;
              const needsLabel = SERIES_NEEDS_DIRECT_LABEL[theme].includes(slot);
              return (
                <div
                  key={name}
                  className="isa-card"
                  style={{ flexDirection: 'row', alignItems: 'center', padding: 'var(--s-3)' }}
                >
                  <span
                    style={{
                      width: 'var(--s-8)',
                      height: 'var(--s-8)',
                      borderRadius: 'var(--r-tile)',
                      background: `var(--${name})`,
                      border: '1px solid var(--line)',
                      flex: 'none',
                    }}
                  />
                  <span>
                    <code className="card-title">--{name}</code>
                    <span className="caption tabular" style={{ display: 'block' }}>
                      {t[name]} · {contrast(t[name]!, t.surface!).toFixed(2)}:1 on surface
                      {needsLabel ? ' · direct label required' : ''}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export const Colours: StoryObj = { render: () => <Swatches /> };

const SCALE: [string, string][] = [
  ['hero', 'Hero figure · 44px · 400 · −0.02em'],
  ['display', 'Display heading · serif 28px'],
  ['section-title', 'Section heading · 20px · 600'],
  ['card-title', 'Card title · 15px · 600'],
  ['body', 'Body · 14px · 400'],
  ['figure', 'Figure in a row · 15px · 500 · tabular'],
  ['micro', 'Micro-label · 11px · 500 · +0.08em caps'],
  ['caption', 'Caption · 12px · 400'],
];

function TypeScale() {
  return (
    <div style={{ display: 'grid', gap: 'var(--s-5)' }}>
      {SCALE.map(([cls, text]) => (
        <div key={cls}>
          <p className={cls}>{cls === 'hero' ? '£96,840' : cls === 'display' ? 'Portfolio health' : text}</p>
          {(cls === 'hero' || cls === 'display') && <p className="caption">{text}</p>}
        </div>
      ))}
    </div>
  );
}

export const Typography: StoryObj = { render: () => <TypeScale /> };

/** Chapter 13's task: typeset a holdings row and update the figures. Nothing should shift horizontally. */
function UpdatingRow() {
  const [tick, setTick] = useState(0);
  const values = [293.1, 1188.04, 12.5].map((v, i) => v + ((tick * (i + 3) * 7.31) % 40) - 20);
  return (
    <div style={{ maxWidth: '36rem' }}>
      <div className="isa-card">
        {['AAPL', 'VWRL', 'TSCO'].map((t, i) => (
          <div
            key={t}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              height: 'var(--h-row-compact)',
            }}
          >
            <span className="card-title">{t}</span>
            <span className="figure">{formatGbpDetail(values[i]!)}</span>
          </div>
        ))}
      </div>
      <button
        type="button"
        className="isa-button isa-button--secondary"
        style={{ marginTop: 'var(--s-4)' }}
        onClick={() => setTick((n) => n + 1)}
      >
        Update figures
      </button>
    </div>
  );
}

export const TabularFigures: StoryObj = { render: () => <UpdatingRow /> };

function SpaceAndRadius() {
  const space = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  return (
    <div style={{ display: 'grid', gap: 'var(--s-7)' }}>
      <section aria-label="Spacing">
        <h2 className="section-title">Spacing: nothing outside these nine</h2>
        {space.map((i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 'var(--s-3)', marginTop: 'var(--s-2)' }}>
            <code className="caption" style={{ width: 'var(--s-8)' }}>
              --s-{i}
            </code>
            <span
              style={{
                height: 'var(--s-3)',
                width: `var(--s-${i})`,
                background: 'var(--ink-secondary)',
                borderRadius: 'var(--r-bar)',
              }}
            />
          </div>
        ))}
      </section>
      <section aria-label="Radii">
        <h2 className="section-title">Radius: one per role</h2>
        <div style={{ display: 'flex', gap: 'var(--s-4)', marginTop: 'var(--s-3)', flexWrap: 'wrap' }}>
          {['card', 'tile', 'pill', 'bar'].map((r) => (
            <div
              key={r}
              style={{
                width: 'var(--s-9)',
                height: 'var(--s-9)',
                background: 'var(--surface)',
                border: '1px solid var(--line)',
                borderRadius: `var(--r-${r})`,
                display: 'grid',
                placeItems: 'center',
              }}
            >
              <span className="caption">{r}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export const SpacingAndRadius: StoryObj = { render: () => <SpaceAndRadius /> };
