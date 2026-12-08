import { json, NO_STORE, apiError, HttpError } from './http';
import { route } from './route';
import { checkPassword, clearSessionCookie, createSessionCookie, isAuthenticated } from './session';
import { clientKey, MAX_FAILURES, recentFailures, recordAttempt, WINDOW_MINUTES } from './throttle';
import { getAllocation } from './screens/allocation';
import { getHoldingDetail, parseRange } from './screens/holdingDetail';
import { getHoldings } from './screens/holdings';
import { getJournal } from './screens/journal';
import { getOverview } from './screens/overview';
import { getRisk } from './screens/risk';
import { getUsage, recordScreenView } from './screens/usage';
import { getWatchlist } from './screens/watchlist';
import {
  completeReview,
  createJournalEntry,
  proposePolicy,
  readJson,
  reconsiderEntry,
  removeWatchlist,
  schemas,
  upsertWatchlist,
} from './writes';

/** One endpoint per screen. Each returns exactly what its screen draws, already joined and computed. */
export const overview = route((_req, ctx) => getOverview(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)));
export const holdings = route((_req, ctx) => getHoldings(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)));
export const risk = route((_req, ctx) => getRisk(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)));
export const allocation = route((_req, ctx) =>
  getAllocation(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)),
);
export const watchlist = route((_req, ctx) => getWatchlist(ctx.sql, ctx.now(), ctx.buildVersion).then((r) => json(r)));

/** A path parameter: Vercel passes [name] segments as query parameters; the dev server passes them too. */
function param(req: Request, name: string): string {
  const value = new URL(req.url).searchParams.get(name);
  if (!value) throw new HttpError('BAD_REQUEST', `Missing ${name}.`);
  return value;
}

function idParam(req: Request): number {
  const id = Number(param(req, 'id'));
  if (!Number.isInteger(id) || id <= 0) throw new HttpError('BAD_REQUEST', 'id must be a positive integer.');
  return id;
}

const created = (data: unknown) => json({ data }, 201, { 'cache-control': NO_STORE });
const done = (data: unknown) => json({ data }, 200, { 'cache-control': NO_STORE });

export const journal = route(
  async (req, ctx) => {
    if (req.method === 'POST') {
      return created(await createJournalEntry(ctx.sql, await readJson(req, schemas.journalEntryInput), ctx.now()));
    }
    return json(await getJournal(ctx.sql, ctx.now(), ctx.buildVersion));
  },
  { methods: ['GET', 'POST'] },
);

export const journalReconsider = route(
  async (req, ctx) =>
    done(await reconsiderEntry(ctx.sql, idParam(req), await readJson(req, schemas.reconsiderInput), ctx.now())),
  { methods: ['POST'] },
);

export const journalReview = route(
  async (req, ctx) =>
    done(await completeReview(ctx.sql, idParam(req), await readJson(req, schemas.reviewInput), ctx.now())),
  { methods: ['POST'] },
);

export const policy = route(
  async (req, ctx) => created(await proposePolicy(ctx.sql, await readJson(req, schemas.policyInput), ctx.now())),
  { methods: ['POST'] },
);

export const watchlistItem = route(
  async (req, ctx) => {
    const ticker = param(req, 'ticker');
    if (req.method === 'DELETE') return done(await removeWatchlist(ctx.sql, ticker));
    return done(await upsertWatchlist(ctx.sql, ticker, await readJson(req, schemas.watchlistInput), ctx.now()));
  },
  { methods: ['PUT', 'DELETE'] },
);

export const holdingDetail = route(async (req, ctx) => {
  const url = new URL(req.url);
  // Vercel passes the [ticker] path segment as a query parameter; so does the dev server.
  const ticker =
    url.searchParams.get('ticker') ?? decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) ?? '');
  if (!ticker || ticker === 'holdings') throw new HttpError('BAD_REQUEST', 'A ticker is required.');
  const range = parseRange(url.searchParams.get('range'));
  return json(await getHoldingDetail(ctx.sql, ctx.now(), ctx.buildVersion, ticker, range));
});

/** GET: screens opened and alerts fired. POST { screen }: count one opening of a screen. */
export const usage = route(
  async (req, ctx) => {
    if (req.method === 'POST') {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return apiError('BAD_REQUEST', 'Send JSON: { "screen": "Risk" }');
      }
      await recordScreenView(ctx.sql, ctx.now(), body);
      return new Response(null, { status: 204, headers: { 'cache-control': NO_STORE } });
    }
    return json(await getUsage(ctx.sql, ctx.now()), 200, { 'cache-control': NO_STORE });
  },
  { methods: ['GET', 'POST'] },
);

/**
 * POST { password } signs in and sets the session cookie; DELETE signs out; GET reports whether signed in.
 * The only endpoint that does not require a session. It reads no portfolio data; it counts failed sign-ins.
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
    const client = clientKey(req);
    const failures = await recentFailures(ctx.sql, client, ctx.now());
    if (failures !== null && failures >= MAX_FAILURES) {
      return apiError('RATE_LIMITED', `Too many wrong passwords. Wait ${WINDOW_MINUTES} minutes, then try again.`);
    }
    const ok = checkPassword(password, ctx.env.APP_PASSWORD);
    await recordAttempt(ctx.sql, client, ok, ctx.now());
    if (!ok) {
      // Also a fixed delay, which still applies when the database cannot count.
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
