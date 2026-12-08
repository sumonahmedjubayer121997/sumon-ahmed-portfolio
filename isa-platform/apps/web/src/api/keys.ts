import type { PriceRange } from '@isa/domain';

/**
 * Every query key, in one place (guide chapter 17). Invalidation has one obvious place to look, and two
 * components can never subscribe to subtly different keys for the same data.
 */
export const keys = {
  session: () => ['session'] as const,
  overview: () => ['overview'] as const,
  holdings: () => ['holdings'] as const,
  holding: (ticker: string, range: PriceRange) => ['holding', ticker, range] as const,
  allocation: () => ['allocation'] as const,
  risk: () => ['risk'] as const,
  watchlist: () => ['watchlist'] as const,
  journal: () => ['journal'] as const,
  usage: () => ['usage'] as const,
};
