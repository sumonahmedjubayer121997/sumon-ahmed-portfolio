// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CorrelationHeatmap, heatmapLayout } from './charts/CorrelationHeatmap';
import { pctTickFormat } from './charts/text';
import { splitRisk } from './charts/WeightRiskStack';
import { Disclosure } from './components/Disclosure';
import { DeltaPill, directionOf } from './components/Pill';
import { StatTile } from './components/StatTile';
import { StatusDot } from './components/Badge';
import { formatGbpCompact, formatPctAbs } from './format';
import { ease, useAnimatedValue } from './hooks/useAnimatedValue';
import { seriesVar } from './series';
import { empty, failed, loading, ready, StateView } from './state';

function mockReducedMotion(reduce: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: reduce && query.includes('reduce'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

beforeEach(() => mockReducedMotion(false));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('StateView', () => {
  const arms = {
    loading: () => 'L',
    empty: () => 'E',
    error: (m: string) => `X:${m}`,
    children: (d: number) => `R:${d}`,
  };
  it.each([
    [loading, 'L'],
    [empty, 'E'],
    [failed('boom'), 'X:boom'],
    [ready(7), 'R:7'],
  ] as const)('renders exactly one arm for %o', (state, text) => {
    const { container } = render(<StateView state={state} {...arms} />);
    expect(container.textContent).toBe(text);
  });
});

describe('Disclosure', () => {
  // A closed panel has zero height but stays mounted for its transition; it must not stay reachable by keyboard.
  it('renders nothing behind a panel until it is first opened', () => {
    render(
      <Disclosure summary="View as table">
        <button type="button">Inside</button>
      </Disclosure>,
    );
    expect(screen.queryByText('Inside')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'View as table' }));
    expect(screen.getByRole('button', { name: 'Inside' })).toBeDefined();
  });

  it('takes a closed panel out of the tab order and the accessibility tree, and puts it back when opened', () => {
    render(
      <Disclosure summary="View as table">
        <button type="button">Inside</button>
      </Disclosure>,
    );
    const trigger = screen.getByRole('button', { name: 'View as table' });
    fireEvent.click(trigger);
    const inside = screen.getByText('Inside');
    expect(inside.closest('[inert]')).toBeNull();
    fireEvent.click(trigger);
    expect(inside.closest('[inert]')).not.toBeNull();
  });
});

describe('CorrelationHeatmap', () => {
  // Found in step 43: a holding that never moves has an undefined correlation, which arrived as null and
  // crashed the card at rho.toFixed(). It must draw as a dash and say why.
  it('draws an undefined pair as a dash and says so in its label', () => {
    render(
      <CorrelationHeatmap
        tickers={['A', 'B', 'MMF']}
        pairs={[
          { a: 'A', b: 'B', rho: 0.5, n: 250 },
          { a: 'A', b: 'MMF', rho: null, n: 250 },
          { a: 'B', b: 'MMF', rho: null, n: 250 },
        ]}
        width={400}
      />,
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('aria-label')).toMatch(/strongest pair is A and B at 0\.50/);
    expect(img.getAttribute('aria-label')).toMatch(/2 pairs are undefined/);
    expect(screen.getAllByText('—')).toHaveLength(2);
  });
});

describe('charts at scale (step 50)', () => {
  it('percentage ticks carry enough decimals to differ, and never read "−0%"', () => {
    const shallow = pctTickFormat(-0.0022, 0);
    expect([-0.002, -0.0015, -0.001, -0.0005, 0].map(shallow)).toEqual([
      '-0.20%',
      '-0.15%',
      '-0.10%',
      '-0.05%',
      '0.00%',
    ]);
    const wide = pctTickFormat(-0.3, 0);
    expect([-0.3, -0.2, -0.1, 0].map(wide)).toEqual(['-30%', '-20%', '-10%', '0%']);
    expect(pctTickFormat(-0.004, 0.004)(-0.00001)).toBe('0.0%');
  });

  it('separates holdings that offset risk, so the bar of risk added still sums to its own whole', () => {
    const r = splitRisk([
      { key: 'A', label: 'A', weight: 0.5, riskShare: 1.3 },
      { key: 'B', label: 'B', weight: 0.3, riskShare: 0.1 },
      { key: 'C', label: 'C', weight: 0.2, riskShare: -0.4 },
    ]);
    expect(r.added).toBeCloseTo(1.4);
    expect(r.offset).toBeCloseTo(0.4);
    expect(r.offsetting.map((h) => h.key)).toEqual(['C']);
  });

  it('a 50-holding matrix keeps a fixed height, turns its column labels, and is wider than a phone', () => {
    const tickers = Array.from({ length: 50 }, (_, i) => `H${String(i + 1).padStart(2, '0')}`);
    const big = heatmapLayout(tickers);
    expect(big.rotate).toBe(true);
    expect(big.cell).toBe(16);
    expect(big.contentWidth).toBeGreaterThan(390);
    const small = heatmapLayout(['SGLB.L', 'SUSA', 'MMF']);
    expect(small.rotate).toBe(false);
    expect(small.cell).toBe(56);
  });
});

describe('DeltaPill', () => {
  it('carries an explicit sign and a word, not only a colour', () => {
    render(<DeltaPill direction="down" value="0.87%" />);
    expect(screen.getByText('−0.87%')).toBeTruthy();
    expect(screen.getByText('decrease of 0.87%')).toBeTruthy();
  });

  it('classifies direction with a flat band around zero', () => {
    expect(directionOf(0.01)).toBe('up');
    expect(directionOf(-0.01)).toBe('down');
    expect(directionOf(0)).toBe('flat');
  });
});

describe('StatTile', () => {
  it('shows the period beside every delta', () => {
    render(
      <StatTile
        label="Value"
        state={ready({ value: '£96,840', delta: { direction: 'up', value: '1.24%', period: 'since yesterday' } })}
      />,
    );
    expect(screen.getByText('since yesterday')).toBeTruthy();
  });

  it('marks itself busy while loading and announces errors', () => {
    const { container, rerender } = render(<StatTile label="Value" state={loading} />);
    expect(container.querySelector('[aria-busy="true"]')).toBeTruthy();
    rerender(<StatTile label="Value" state={failed('The database cannot be reached.')} />);
    expect(screen.getByRole('alert').textContent).toContain('The database cannot be reached.');
  });
});

describe('StatusDot', () => {
  it('always renders its word', () => {
    render(<StatusDot tone="warn" label="Review due" />);
    expect(screen.getByText('Review due')).toBeTruthy();
  });
});

describe('series slots', () => {
  it('assigns in order and refuses a fifth series on one chart', () => {
    expect(seriesVar(0)).toBe('var(--series-1)');
    expect(seriesVar(3)).toBe('var(--series-4)');
    expect(() => seriesVar(4)).toThrow(/fold the rest into "Other"/);
  });
});

describe('formatting', () => {
  it('shortens rather than wrapping', () => {
    expect(formatGbpCompact(56_860)).toBe('£56.9K');
    expect(formatGbpCompact(1_240_000)).toBe('£1.24M');
    expect(formatGbpCompact(950)).toBe('£950');
    expect(formatPctAbs(-0.0714)).toBe('7.14%');
  });
});

describe('motion', () => {
  it('uses one easing curve that starts at 0, ends at 1 and never overshoots', () => {
    expect(ease(0)).toBeCloseTo(0, 6);
    expect(ease(1)).toBeCloseTo(1, 6);
    let prev = 0;
    for (let t = 0.05; t <= 1; t += 0.05) {
      const y = ease(t);
      expect(y).toBeGreaterThanOrEqual(prev);
      expect(y).toBeLessThanOrEqual(1 + 1e-9);
      prev = y;
    }
  });

  it('jumps straight to the new value under prefers-reduced-motion', () => {
    mockReducedMotion(true);
    const { result, rerender } = renderHook(({ v }) => useAnimatedValue(v, 400), { initialProps: { v: 100 } });
    rerender({ v: 200 });
    expect(result.current).toBe(200);
  });

  it('animates through intermediate values when the value changes, and stays still when it does not', () => {
    let now = 0;
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const { result, rerender } = renderHook(({ v }) => useAnimatedValue(v, 400), { initialProps: { v: 100 } });

    rerender({ v: 100 });
    expect(frames).toHaveLength(0); // an unchanged refresh schedules nothing

    rerender({ v: 200 });
    act(() => {
      now = 200;
      frames.shift()!(now);
    });
    expect(result.current).toBeGreaterThan(100);
    expect(result.current).toBeLessThan(200);
    act(() => {
      now = 400;
      frames.shift()!(now);
    });
    expect(result.current).toBe(200);
    vi.unstubAllGlobals();
  });
});
