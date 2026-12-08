import { z } from 'zod';

/**
 * Write payloads, shared by the forms (which validate on blur) and the API (which validates again, because the
 * browser is not a trust boundary). Shares are decimal fractions, as everywhere; forms convert percent at the edge.
 */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-08');
const fraction = (label: string, max = 1) =>
  z
    .number({ error: `${label} must be a number` })
    .gt(0, `${label} must be above 0%`)
    .max(max, `${label} cannot exceed ${max * 100}%`);
const text = (label: string, max = 2000) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);
const optionalText = (max = 2000) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const JOURNAL_ACTIONS = ['buy', 'sell', 'hold', 'rejected'] as const;

export const journalEntryInput = z
  .object({
    entryDate: isoDate,
    action: z.enum(JOURNAL_ACTIONS),
    ticker: z.string().trim().min(1).optional(),
    sizeGbp: z.number().nonnegative().optional(),
    price: z.number().positive().optional(),
    thesis: text('The thesis', 1200),
    mustBeTrue: text('What must be true'),
    wouldProveWrong: text('What would prove you wrong'),
    premortem: optionalText(),
    intrinsicValue: z.number().positive().optional(),
    mos: z.number().min(0).max(0.99).optional(),
    checklistScore: z.number().int().min(0).max(20).optional(),
    emotionalState: z.number().int().min(1, 'Choose 1 to 5').max(5, 'Choose 1 to 5'),
    holdingPeriod: optionalText(100),
    review6m: isoDate.optional(),
    review12m: isoDate.optional(),
  })
  .refine((e) => e.action === 'hold' || e.action === 'rejected' || e.ticker, {
    message: 'A buy or sell needs an instrument',
    path: ['ticker'],
  });
export type JournalEntryInput = z.infer<typeof journalEntryInput>;

export const reconsiderInput = z.object({
  thesis: text('The thesis', 1200),
  mustBeTrue: text('What must be true'),
  wouldProveWrong: text('What would prove you wrong'),
  decision: z.enum(['proceed', 'abandon']),
});
export type ReconsiderInput = z.infer<typeof reconsiderInput>;

export const reviewInput = z.object({
  which: z.enum(['6m', '12m']),
  outcome: text('The outcome'),
  thesisOrLuck: z.enum(['thesis', 'luck', 'unclear']),
});
export type ReviewInput = z.infer<typeof reviewInput>;

export const policyInput = z
  .object({
    effectiveFrom: isoDate,
    maxPositionAtCost: fraction('Max position at cost'),
    maxPositionAfterGrowth: fraction('Max position after growth'),
    maxSector: fraction('Max sector'),
    maxSatellitesTotal: z.number().min(0).max(1),
    maxSatelliteCount: z.number().int().min(0).max(100),
    minPositionGbp: z.number().min(0),
    rebalanceBand: fraction('Rebalancing band', 0.5),
    note: optionalText(500),
    targets: z.array(z.object({ ticker: z.string().min(1), target: z.number().min(0).max(1) })),
  })
  .refine((p) => p.targets.length === 0 || Math.abs(p.targets.reduce((s, t) => s + t.target, 0) - 1) < 0.0001, {
    message: 'Targets must add up to 100%',
    path: ['targets'],
  });
export type PolicyInput = z.infer<typeof policyInput>;

export const watchlistInput = z.object({
  intrinsicValue: z.number().positive('Intrinsic value must be above 0'),
  mosTarget: z.number().min(0).max(0.9, 'A margin of safety above 90% leaves no price to buy at'),
  thesis: optionalText(),
});
export type WatchlistInput = z.infer<typeof watchlistInput>;

/** The earliest date a policy proposed on `today` may take effect: the 14-day cooling period (schema D-014). */
export function earliestEffectiveDate(today: string): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 14);
  return d.toISOString().slice(0, 10);
}

/** Default review dates: six and twelve months after the decision. */
export function reviewDates(entryDate: string): { review6m: string; review12m: string } {
  const add = (months: number) => {
    const d = new Date(`${entryDate}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + months);
    return d.toISOString().slice(0, 10);
  };
  return { review6m: add(6), review12m: add(12) };
}
