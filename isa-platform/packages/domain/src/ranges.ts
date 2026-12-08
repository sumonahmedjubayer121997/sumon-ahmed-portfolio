import type { PriceRange } from './api';

/**
 * Ranges in trading days, not calendar arithmetic: "1M" is the last 21 sessions, so the window keeps its length
 * across holidays. ALL is null here because it means "since first held", which depends on the holding.
 */
export const RANGE_TRADING_DAYS: Record<PriceRange, number | null> = {
  '1M': 21,
  '3M': 63,
  '6M': 126,
  '1Y': 252,
  '5Y': 1260,
  ALL: null,
};

export const PRICE_RANGES = Object.keys(RANGE_TRADING_DAYS) as PriceRange[];

export function isPriceRange(value: unknown): value is PriceRange {
  return typeof value === 'string' && value in RANGE_TRADING_DAYS;
}
