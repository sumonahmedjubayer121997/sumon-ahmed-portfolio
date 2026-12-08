import { json, NO_STORE, apiError, HttpError } from './http';
import { route } from './route';
import { checkPassword, clearSessionCookie, createSessionCookie, isAuthenticated } from './session';
import { getAllocation } from './screens/allocation';
import { getHoldingDetail, parseRange } from './screens/holdingDetail';
import { getHoldings } from './screens/holdings';
import { getJournal } from './screens/journal';
import { getOverview } from './screens/overview';
import { getRisk } from './screens/risk';

/** One endpoint per screen. Each returns exactly what its screen draws, already joined and computed. */
export const overview = route((_req, ctx) => getOverview(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)));
export const holdings = route((_req, ctx) => getHoldings(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)));
export const risk = route((_req, ctx) => getRisk(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)));
export const allocation = route((_req, ctx) =>
  getAllocation(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)),
);
export const journal = route((_req, ctx) => getJournal(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)));

export const holdingDetail = route(async (req, ctx) => {
  const url = new URL(req.url);
  // Vercel passes the [ticker] path segment as a query parameter; the dev server passes it in the path.
  const ticker =
    url.searchParams.get('ticker') ?? decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) ?? '');
  if (!ticker || ticker === 'holdings') throw new HttpError('BAD_REQUEST', 'A ticker is required.');
  const range = parseRange(url.searchParams.get('range'));
  return json(await getHoldingDetail(ctx.sql, ctx.now(), ctx.buildVersion, ticker, range));
});

/**
 * POST { password } signs in and sets the session cookie; DELETE signs out; GET reports whether signed in.
 * The only endpoint that does not require a session, and the only one that touches no data.
 */
export const session = route(
  async (req, ctx) => {
    if (req.method === 'GET') {
      return json({ authenticated: isAuthenticated(req, ctx.env.SESSION_SECRET, ctx.now()) }, 200, {
        'cache-control': NO_STORE,
      });
    }
    if (req.method === 'DELETE') {
      return new Response(null, {
        status: 204,
        headers: { 'set-cookie': clearSessionCookie(), 'cache-control': NO_STORE },
      });
    }
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return apiError('BAD_REQUEST', 'Send JSON: { "password": "..." }');
    }
    const password = typeof body === 'object' && body !== null ? (body as { password?: unknown }).password : undefined;
    if (!checkPassword(password, ctx.env.APP_PASSWORD)) {
      // A fixed delay makes guessing slow without any state to store.
      await new Promise((r) => setTimeout(r, 400));
      return apiError('UNAUTHORISED', 'Wrong password.');
    }
    return new Response(null, {
      status: 204,
      headers: { 'set-cookie': createSessionCookie(ctx.env.SESSION_SECRET, ctx.now()), 'cache-control': NO_STORE },
    });
  },
  { auth: false, methods: ['GET', 'POST', 'DELETE'] },
);
