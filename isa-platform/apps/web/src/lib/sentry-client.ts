// Loaded on demand by monitoring.ts, only when a DSN is configured. Named imports and a hand-picked set of
// integrations let the bundler drop the rest of the SDK: the full browser SDK was 149 KB compressed, over the
// on-demand budget, and this is what it needs to report an error.
import {
  BrowserClient,
  captureException,
  dedupeIntegration,
  defaultStackParser,
  globalHandlersIntegration,
  linkedErrorsIntegration,
  makeFetchTransport,
  setCurrentClient,
} from '@sentry/browser';
import { redactKeys, scrubEvent, type ScrubbableEvent } from './monitoring';

export function createTracker(dsn: string, environment: string): (error: unknown, where: string) => void {
  const client = new BrowserClient({
    dsn,
    environment,
    transport: makeFetchTransport,
    stackParser: defaultStackParser,
    // Uncaught errors and rejections, causes chained through `cause`, and no duplicates. No tracing, no replay.
    integrations: [globalHandlersIntegration(), linkedErrorsIntegration(), dedupeIntegration()],
    // One user: keep every event.
    sampleRate: 1,
    beforeSend: (event) => scrubEvent(event as ScrubbableEvent & typeof event),
    beforeBreadcrumb: (crumb) => (crumb.data ? { ...crumb, data: redactKeys(crumb.data) } : crumb),
  });
  setCurrentClient(client);
  client.init();
  return (error, where) => {
    captureException(error, { tags: { where } });
  };
}
