import { PRICE_RANGES } from '@isa/domain';
import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { z } from 'zod';

/**
 * View state lives in the URL (guide chapter 19): every view is linkable, the back button works, a reload restores
 * it. Parsed through Zod with defaults, so a hand-edited or truncated URL degrades to a sensible view.
 */
const Filters = z.object({
  range: z.enum(PRICE_RANGES as [string, ...string[]]).catch('1Y'),
  ticker: z.string().min(1).optional().catch(undefined),
  sort: z.string().min(1).optional().catch(undefined),
  dir: z.enum(['asc', 'desc']).optional().catch(undefined),
  /** A brushed window inside the loaded range (yyyy-mm-dd), so a zoomed view is linkable and survives a reload. */
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  /** Up to four tickers for the indexed comparison, comma-separated. */
  compare: z.string().min(1).optional().catch(undefined),
});
export type Filters = z.infer<typeof Filters>;

export function parseFilters(params: URLSearchParams): Filters {
  return Filters.parse(Object.fromEntries(params));
}

export function useFilters() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(params), [params]);
  const set = useCallback(
    (patch: Partial<Record<keyof Filters, string | undefined>>) => {
      // replace: a filter nudge is not a history entry, or going back would take fifteen taps.
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch)) {
            if (v == null || v === '') next.delete(k);
            else next.set(k, v);
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  return [filters, set] as const;
}
