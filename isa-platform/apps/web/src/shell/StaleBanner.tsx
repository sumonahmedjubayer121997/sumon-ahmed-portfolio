import type { ApiMeta } from '@isa/domain';
import { Callout } from '@isa/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { fmtDateTime } from '../lib/format';

/** The freshest meta block among the queries in the cache: the one the current screen just loaded. */
function useLatestMeta(): ApiMeta | null {
  const cache = useQueryClient().getQueryCache();
  return useSyncExternalStore(
    (onChange) => cache.subscribe(onChange),
    () => {
      let best: { at: number; meta: ApiMeta } | null = null;
      for (const q of cache.getAll()) {
        const meta = (q.state.data as { meta?: ApiMeta } | undefined)?.meta;
        if (meta && q.state.dataUpdatedAt && (!best || q.state.dataUpdatedAt > best.at))
          best = { at: q.state.dataUpdatedAt, meta };
      }
      return best?.meta ?? null;
    },
  );
}

/**
 * Says so when the data is older than the collection schedule allows (meta.stale, decided on the server). A
 * dashboard that silently shows old numbers is the failure this whole system is built to avoid.
 */
export function StaleBanner() {
  const meta = useLatestMeta();
  if (!meta?.stale) return null;
  return (
    <Callout tone="warn" title="This data is out of date" live>
      The latest collection is from {meta.asOf ? fmtDateTime(meta.asOf) : 'an unknown time'}, and a scheduled run is
      overdue. Figures below may not reflect today.
    </Callout>
  );
}
