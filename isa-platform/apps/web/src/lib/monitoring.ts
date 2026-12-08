/**
 * Error tracking (guide chapters 30 and 32), off unless VITE_SENTRY_DSN is set. A DSN is not a secret: it only
 * lets a browser send events, which is why Sentry documents putting it in client code. The SDK is loaded only
 * when it is configured, so it costs the first download nothing.
 *
 * Every event is scrubbed before it leaves the browser: error trackers capture request context generously, and
 * this application's requests carry a session cookie.
 */

const SENSITIVE_KEY = /token|key|secret|auth|password|passwd|cookie|session|dsn|credential/i;
const REDACTED = '[redacted]';

/** Replaces the value of any key that looks sensitive, at any depth. */
export function redactKeys<T>(value: T, depth = 0): T {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return (value as unknown[]).map((v) => redactKeys(v, depth + 1)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = SENSITIVE_KEY.test(k) ? REDACTED : redactKeys(v, depth + 1);
  }
  return out as T;
}

export interface ScrubbableEvent {
  request?: { headers?: Record<string, string>; cookies?: unknown; data?: unknown; query_string?: unknown };
  user?: unknown;
  extra?: Record<string, unknown>;
  contexts?: Record<string, unknown>;
  tags?: Record<string, unknown>;
  breadcrumbs?: { data?: Record<string, unknown> }[];
}

/** Sentry's beforeSend: no cookies, no Authorization header, no request body, no user, no sensitive keys. */
export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  const e = { ...event };
  if (e.request) {
    const { headers, ...rest } = e.request;
    e.request = { ...rest, cookies: undefined, data: undefined };
    if (headers) {
      e.request.headers = Object.fromEntries(
        Object.entries(headers).filter(([k]) => !/^(authorization|cookie|set-cookie)$/i.test(k)),
      );
    }
  }
  delete e.user;
  if (e.extra) e.extra = redactKeys(e.extra);
  if (e.contexts) e.contexts = redactKeys(e.contexts);
  if (e.tags) e.tags = redactKeys(e.tags);
  if (e.breadcrumbs) e.breadcrumbs = e.breadcrumbs.map((b) => (b.data ? { ...b, data: redactKeys(b.data) } : b));
  return e;
}

let capture: ((error: unknown, where: string) => void) | null = null;

/** Starts error tracking when a DSN is configured; resolves to whether it started. */
export async function startErrorTracking(dsn: string | undefined): Promise<boolean> {
  if (!dsn) return false;
  const { createTracker } = await import('./sentry-client');
  capture = createTracker(dsn, import.meta.env.MODE);
  return true;
}

/** Reports an error caught by a card's boundary. A no-op when tracking is off. */
export function reportError(error: unknown, where: string): void {
  capture?.(error, where);
}
