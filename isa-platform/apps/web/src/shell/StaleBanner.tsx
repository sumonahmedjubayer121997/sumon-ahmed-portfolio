import type { ApiMeta } from '@isa/domain';
import { Callout } from '@isa/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { fmtDateTime } from '../lib/format';
import { useOffline } from '../lib/offline';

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
 * Says so when the figures cannot be trusted to be current (guide chapter 32): collection failing twice in a row,
 * or data older than the schedule allows (both decided on the server). A dashboard that silently shows old numbers
 * is the failure this whole system is built to avoid; a number you cannot trust must look untrustworthy.
 * Also labels synthetic sample data, so a screenshot of it is never mistaken for, or taken as, real holdings.
 */
export function StaleBanner() {
  const meta = useLatestMeta();
  const offline = useOffline();
  if (offline) {
    return (
      <Callout tone="warn" title="You are offline" live>
        {offline === 'none'
          ? 'There is no copy of this screen from the last 24 hours to show.'
          : `Showing the copy saved at ${fmtDateTime(offline)}. It may not reflect today, and nothing will update until you are back online.`}
      </Callout>
    );
  }
  if (!meta) return null;
  const asOf = meta.asOf ? fmtDateTime(meta.asOf) : 'an unknown time';
  return (
    <>
      {meta.failingRuns >= 2 ? (
        <Callout tone="warn" title="Collection is failing" live>
          The last {meta.failingRuns} collections failed, so the figures below are from {asOf} and will not update until
          it is fixed. A revoked or expired broker key is the usual cause.
        </Callout>
      ) : meta.stale ? (
        <Callout tone="warn" title="This data is out of date" live>
          The latest collection is from {asOf}, and a scheduled run is overdue. Figures below may not reflect today.
        </Callout>
      ) : null}
      {meta.sample && (
        <p className="isa-sample-note">
          <span className="isa-sample-note__dot" aria-hidden="true" />
          <span>
            <strong>Sample data:</strong> every figure is synthetic, safe to screenshot and share.
          </span>
        </p>
      )}
    </>
  );
}
