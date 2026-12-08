import type { ApiResponse } from '@isa/domain';
import type { DataState } from '@isa/ui';
import type { UseQueryResult } from '@tanstack/react-query';

/**
 * Turns a query into the library's four states. NO_DATA (working, nothing to show) becomes empty; a failed
 * request becomes error with the API's readable message; never a blank card.
 */
export function toState<T, D>(
  query: UseQueryResult<ApiResponse<T>>,
  select: (data: T) => D,
  isEmpty?: (data: D) => boolean,
): DataState<D> {
  if (query.isPending) return { status: 'loading' };
  if (query.isError) return { status: 'error', message: query.error.message };
  const selected = select(query.data.data);
  if (isEmpty ? isEmpty(selected) : query.data.meta.notice?.code === 'NO_DATA') return { status: 'empty' };
  return { status: 'ready', data: selected };
}
