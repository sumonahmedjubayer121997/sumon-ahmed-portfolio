import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast, distance, lightnessChroma, parseTokens, VISIONS } from './color';
import { MAX_SERIES_PER_CHART, SERIES_NEEDS_DIRECT_LABEL, SERIES_SLOTS } from './series';

/**
 * Re-validates the palette after every edit (guide Appendix A: "the colour-blindness guarantee does not survive
 * edits automatically"). WCAG 2.2 AA: 4.5:1 for text, 3:1 for large text, interface components and chart marks.
 */
const css = readFileSync(new URL('./styles/tokens.css', import.meta.url), 'utf8');
const themes = parseTokens(css);

const TEXT = 4.5;
const NON_TEXT = 3;

describe.each(['light', 'dark'] as const)('%s theme', (theme) => {
  const t = themes[theme];
  const c = (a: string, b: string) => contrast(t[a]!, t[b]!);

  it('defines every token that the light theme defines', () => {
    expect(Object.keys(themes.dark).sort()).toEqual(Object.keys(themes.light).sort());
  });

  it.each([
    ['ink', 'bg'],
    ['ink', 'surface'],
    ['ink', 'surface-sunken'],
    ['ink-secondary', 'bg'],
    ['ink-secondary', 'surface'],
    ['ink-secondary', 'surface-sunken'],
    ['accent-ink', 'accent-wash'],
    ['accent-ink', 'surface'],
    ['on-accent', 'accent'],
    ['up', 'surface'],
    ['up', 'up-wash'],
    ['down', 'surface'],
    ['down', 'down-wash'],
    ['warn', 'surface'],
    ['warn', 'warn-wash'],
  ])('text: %s on %s is at least 4.5:1', (fg, bg) => {
    expect(c(fg, bg)).toBeGreaterThanOrEqual(TEXT);
  });

  it.each([
    ['focus', 'bg'],
    ['focus', 'surface'],
    ['focus', 'surface-sunken'],
    ['up', 'bg'],
    ['down', 'bg'],
  ])('interface: %s against %s is at least 3:1', (fg, bg) => {
    expect(c(fg, bg)).toBeGreaterThanOrEqual(NON_TEXT);
  });

  it('keeps every chart label readable on the fill it sits on', () => {
    const strongText = theme === 'light' ? 'on-fill' : 'bg';
    // Heatmap cells and hex steps: strong ends carry light (or, in dark mode, dark) text; the middle steps carry ink.
    for (const fill of ['div-neg-2', 'div-pos-2', 'seq-4', 'seq-5'])
      expect(c(strongText, fill)).toBeGreaterThanOrEqual(TEXT);
    for (const fill of ['div-neg-1', 'div-mid', 'div-pos-1', 'seq-1', 'seq-2', 'seq-3'])
      expect(c('ink', fill)).toBeGreaterThanOrEqual(TEXT);
    // A value printed inside a bar.
    expect(c('on-fill', 'series-1')).toBeGreaterThanOrEqual(TEXT);
    // Tooltips: the page background on ink.
    expect(c('bg', 'ink')).toBeGreaterThanOrEqual(TEXT);
  });

  it('keeps ink-tertiary below text contrast, so it stays decorative (lint forbids it as text colour)', () => {
    expect(c('ink-tertiary', 'surface')).toBeLessThan(TEXT);
  });

  const series = Array.from({ length: SERIES_SLOTS }, (_, i) => t[`series-${i + 1}`]!);
  const lead = series.slice(0, MAX_SERIES_PER_CHART);

  it('lists exactly the series slots below 3:1 as needing a direct label', () => {
    const faint = series.flatMap((hex, i) => (contrast(hex, t.surface!) < NON_TEXT ? [i + 1] : []));
    expect(faint).toEqual(SERIES_NEEDS_DIRECT_LABEL[theme]);
  });

  it.each(VISIONS)('the first four series stay distinguishable with %s vision', (vision) => {
    let min = Infinity;
    for (let i = 0; i < lead.length; i++)
      for (let j = i + 1; j < lead.length; j++) min = Math.min(min, distance(lead[i]!, lead[j]!, vision));
    // OKLab ΔE ×100. Below ~10, two thin lines are hard to tell apart; the guide's own palette scored 0.4 in dark mode.
    expect(min).toBeGreaterThanOrEqual(11.5);
  });

  it('never makes a leading series look like the accent, a gain or a loss', () => {
    for (const hex of lead) {
      for (const ui of ['accent', 'up', 'down']) expect(distance(hex, t[ui]!)).toBeGreaterThanOrEqual(12);
    }
  });

  it('orders the sequential scale by lightness, so bigger reads as more', () => {
    const ls = [1, 2, 3, 4, 5].map((i) => lightnessChroma(t[`seq-${i}`]!).l);
    const direction = theme === 'light' ? -1 : 1; // light: pale to dark; dark: dim to bright
    for (let i = 1; i < ls.length; i++) expect(Math.sign(ls[i]! - ls[i - 1]!)).toBe(direction);
  });

  it('puts a neutral grey at the diverging midpoint, so zero reads as zero', () => {
    expect(lightnessChroma(t['div-mid']!).c).toBeLessThan(0.02);
    expect(distance(t['div-neg-2']!, t['div-pos-2']!, 'deutan')).toBeGreaterThan(15);
  });
});
