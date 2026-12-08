/**
 * The series palette's contract. Slots are CSS custom properties, assigned in order.
 * Slots below 3:1 against the card surface must never rely on colour alone: charts give them a direct label.
 * tokens.test.ts checks this list against the actual contrast, so it cannot drift from the palette.
 */
export const SERIES_SLOTS = 7;
export const MAX_SERIES_PER_CHART = 4;

export const SERIES_NEEDS_DIRECT_LABEL: Record<'light' | 'dark', readonly number[]> = {
  light: [2, 5],
  dark: [],
};

export function seriesVar(index: number): string {
  if (!Number.isInteger(index) || index < 0) throw new RangeError('series index must be a non-negative integer');
  if (index >= MAX_SERIES_PER_CHART) {
    throw new RangeError(`more than ${MAX_SERIES_PER_CHART} series on one chart: fold the rest into "Other"`);
  }
  return `var(--series-${index + 1})`;
}
