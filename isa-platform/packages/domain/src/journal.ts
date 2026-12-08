/** Emotional state (1 to 5) at or above which a logged sale waits before it counts as decided. */
export const COOLING_EMOTIONAL_STATE = 4;
export const COOLING_DAYS = 7;

/**
 * The seven-day rule. The application cannot and should not prevent a sale; it records that the decision was
 * made in an agitated state and asks the same questions a week later. Dates are ISO yyyy-mm-dd.
 */
export function coolingUntil(entry: { action: string; emotionalState: number; entryDate: string }): string | null {
  if (entry.action !== 'sell' || entry.emotionalState < COOLING_EMOTIONAL_STATE) return null;
  const d = new Date(`${entry.entryDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new RangeError(`invalid entryDate: ${entry.entryDate}`);
  d.setUTCDate(d.getUTCDate() + COOLING_DAYS);
  return d.toISOString().slice(0, 10);
}
