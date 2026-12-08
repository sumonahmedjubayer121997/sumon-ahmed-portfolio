import { hoursBehindSchedule, isStale } from '@isa/domain';
import type { Context } from './context';
import { NO_STORE } from './http';
import { loadProvenance } from './meta';

/**
 * GET /api/health, for an uptime monitor (guide chapter 32). No session: a monitor cannot sign in, so it reveals
 * only timestamps and counts, never a holding or a value. Degraded is a 503, because a monitor reads status codes,
 * not bodies: a 200 that says "degraded" would never alert anyone.
 *
 * Degraded when: nothing has been collected; the data is behind the collection schedule (decided with the same
 * rule as the stale banner); or the last two collections failed. One failure is not news.
 */
export async function health(request: Request, ctx: () => Context): Promise<Response> {
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': NO_STORE };
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(JSON.stringify({ status: 'method-not-allowed' }), { status: 405, headers });
  }
  try {
    const c = ctx();
    const now = c.now();
    const p = await loadProvenance(c.sql);
    const stale = p.asOf !== null && isStale(p.asOf, now);
    const reasons = [
      ...(p.asOf === null ? ['nothing collected yet'] : []),
      ...(stale ? ['behind the collection schedule'] : []),
      ...(p.failingRuns >= 2 ? [`the last ${p.failingRuns} collections failed`] : []),
    ];
    const body = {
      status: reasons.length ? 'degraded' : 'ok',
      reasons,
      latestSnapshot: p.asOf?.toISOString() ?? null,
      hoursBehindSchedule: p.asOf ? Math.round(hoursBehindSchedule(p.asOf, now) * 10) / 10 : null,
      consecutiveFailures: p.failingRuns,
      checkedAt: now.toISOString(),
    };
    return new Response(JSON.stringify(body), { status: reasons.length ? 503 : 200, headers });
  } catch {
    // The database or the configuration is broken: down, with no detail for an unauthenticated caller.
    return new Response(JSON.stringify({ status: 'down' }), { status: 503, headers });
  }
}
