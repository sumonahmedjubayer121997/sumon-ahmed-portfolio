import type {
  AllocationData,
  ApiResponse,
  HoldingDetailData,
  HoldingsData,
  JournalData,
  JournalEntryInput,
  OverviewData,
  PolicyInput,
  PriceRange,
  ReconsiderInput,
  ReviewInput,
  RiskData,
  UsageData,
  WatchlistData,
  WatchlistInput,
} from '@isa/domain';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import { clearSavedData } from '../lib/offline';
import { keys } from './keys';

// Server state lives in TanStack Query and is read directly: never copied into component state.

export const useSession = () =>
  useQuery({
    queryKey: keys.session(),
    queryFn: () => api.get<{ authenticated: boolean }>('/api/session'),
    staleTime: Infinity,
  });

export const useOverview = () =>
  useQuery({ queryKey: keys.overview(), queryFn: () => api.get<ApiResponse<OverviewData>>('/api/overview') });
export const useHoldings = () =>
  useQuery({ queryKey: keys.holdings(), queryFn: () => api.get<ApiResponse<HoldingsData>>('/api/holdings') });
export const useHolding = (ticker: string, range: PriceRange) =>
  useQuery({
    queryKey: keys.holding(ticker, range),
    queryFn: () =>
      api.get<ApiResponse<HoldingDetailData>>(`/api/holdings/${encodeURIComponent(ticker)}?range=${range}`),
    placeholderData: (previous) => previous, // keep the old range on screen while the new one loads
  });
/** Several holdings at once, for the indexed comparison: the same endpoint and keys as the detail screen. */
export const useHoldingsCompared = (tickers: readonly string[], range: PriceRange) =>
  useQueries({
    queries: tickers.map((ticker) => ({
      queryKey: keys.holding(ticker, range),
      queryFn: () =>
        api.get<ApiResponse<HoldingDetailData>>(`/api/holdings/${encodeURIComponent(ticker)}?range=${range}`),
    })),
  });

export const useAllocation = () =>
  useQuery({ queryKey: keys.allocation(), queryFn: () => api.get<ApiResponse<AllocationData>>('/api/allocation') });
export const useRisk = () =>
  useQuery({ queryKey: keys.risk(), queryFn: () => api.get<ApiResponse<RiskData>>('/api/risk') });
export const useWatchlist = () =>
  useQuery({ queryKey: keys.watchlist(), queryFn: () => api.get<ApiResponse<WatchlistData>>('/api/watchlist') });
export const useUsage = () =>
  useQuery({ queryKey: keys.usage(), queryFn: () => api.get<{ data: UsageData }>('/api/usage') });
export const useJournal = () =>
  useQuery({ queryKey: keys.journal(), queryFn: () => api.get<ApiResponse<JournalData>>('/api/journal') });

export function useSignIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => api.post<void>('/api/session', { password }),
    onSuccess: () => qc.setQueryData(keys.session(), { authenticated: true }),
  });
}

export function useSignOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.del<void>('/api/session'),
    onSuccess: async () => {
      // Signed out first, on the session query the shell is already watching: clearing the cache before setting
      // it left the shell attached to a removed query, so the screen never changed (found in step 49, the first
      // time sign-out was tested end to end). Then the portfolio leaves memory and the device.
      qc.setQueryData(keys.session(), { authenticated: false });
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
      await clearSavedData();
    },
  });
}

export function useCreateJournalEntry() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entry: JournalEntryInput) =>
      api.post<{ data: { id: number; coolingUntil: string | null } }>('/api/journal', entry),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.journal() }),
        qc.invalidateQueries({ queryKey: keys.overview() }),
      ]),
  });
}

export function useReconsider(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (answers: ReconsiderInput) => api.post(`/api/journal/${id}/reconsider`, answers),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.journal() }),
  });
}

export function useReview(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (review: ReviewInput) => api.post(`/api/journal/${id}/review`, review),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: keys.journal() }),
        qc.invalidateQueries({ queryKey: keys.overview() }),
      ]),
  });
}

export function useProposePolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (policy: PolicyInput) =>
      api.post<{ data: { id: number; effectiveFrom: string } }>('/api/policy', policy),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.allocation() }),
  });
}

export function useSaveWatchlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ ticker, item }: { ticker: string; item: WatchlistInput }) =>
      api.put(`/api/watchlist/${encodeURIComponent(ticker)}`, item),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.watchlist() }),
  });
}

export function useRemoveWatchlist() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ticker: string) => api.del(`/api/watchlist/${encodeURIComponent(ticker)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.watchlist() }),
  });
}
