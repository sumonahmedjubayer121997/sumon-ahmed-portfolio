# Decisions

One entry per non-obvious choice, dated. Each is made once and not revisited without a reason, which goes in a new
entry rather than an edit.

Entries D-001 to D-012 were drafted on 2026-12-08 from the guide's recommendations (chapters 3 to 5). **Sumon: change
any you disagree with and write your reason.** An entry nobody has objected to stands. Entries marked _proposed_ need
an answer before the step named in them.

## D-001 · 2026-12-08 · The stack

| Decision       | Choice                   | Why                                                                                                            |
| -------------- | ------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Language       | TypeScript, strict       | A numerical app without types fails silently: one `undefined` in a sum becomes `NaN` and a blank chart.        |
| Build tool     | Vite                     | The instrument sits behind a password with no search engine to please, so a plain SPA is enough.               |
| UI library     | React                    | Already known; the portfolio site uses it.                                                                     |
| Styling        | Tailwind + CSS variables | Tokens live in one CSS file and Tailwind reads them; no runtime cost from CSS-in-JS.                           |
| Components     | Radix primitives         | Keyboard and screen-reader behaviour comes done, so effort goes into the data, not the menus.                  |
| Server state   | TanStack Query           | Caching, refetching and invalidation without a hand-written fetch layer that grows into the same thing.        |
| Client state   | URL + small store        | Filters in the URL make every view shareable and reload-safe; nothing here needs Redux.                        |
| Charts         | visx                     | D3 maths with React rendering; custom charts (underwater, clustered heatmap) are the same work as simple ones. |
| Maps           | MapLibre GL              | Open source and needs no account token.                                                                        |
| Database       | PostgreSQL               | `corr()` and window functions do the core risk maths in one query, next to the data.                           |
| Hosting (DB)   | Supabase or Neon         | Managed Postgres with a free tier; either works. Choose at step 13.                                            |
| Hosting (app)  | Vercel                   | A preview deploy per branch, and the API runs beside the app as functions (see D-004).                         |
| Ingestion      | Python + GitHub Actions  | Scheduled runs with no server to keep alive; pandas handles the indicator maths.                               |
| Validation     | Zod and Pydantic         | Every external payload is parsed once at the boundary, in both languages.                                      |
| Unit tests     | Vitest                   | Same transform pipeline as the app, so tests and build cannot disagree.                                        |
| Property tests | fast-check               | Financial invariants (weights sum to one, drawdown is never positive) are what property tests are for.         |
| E2E and visual | Playwright               | One tool for the end-to-end test and chart screenshots.                                                        |
| Errors         | Sentry                   | One place for errors from both the web app and the ingestion job.                                              |

**Note on Firebase.** The portfolio site runs on Firebase, so Postgres is the choice that may feel wrong here. The
correlation matrix is the reason: in Postgres it is one query; in Firestore it is thousands of billed document reads
assembled by hand in application code. Supabase also gives the auth, row-level security and REST layer that Firebase
would have provided.

## D-002 · 2026-12-08 · Deferred, on purpose

Not used until a concrete problem asks for it:

- **Monorepo tooling (Nx, Turborepo).** Plain npm workspaces are enough for two apps and one package.
- **Docker.** Managed Postgres and hosted builds leave nothing local worth containerising.
- **GraphQL.** One client, whose queries are known in advance.
- **A state machine library.** The client state is "which filter is applied".
- **Microservices.** Stated only to be dismissed.

## D-003 · 2026-12-08 · One user

One person, one portfolio, one password. No accounts table, no roles, no `user_id` column on any row. Authentication is
one environment variable and an `httpOnly`, `secure`, `sameSite=strict` session cookie. Multi-user would be a rewrite
of every query, index and cache key, so it is ruled out now rather than left as "maybe one day". The password check
goes in before the first deploy, because the deploy is what creates a public URL.

## D-004 · 2026-12-08 · Where computation happens

- **Server, and stored:** anything that must be auditable, reproducible or used by more than one screen: XIRR,
  correlation, volatility, expected shortfall, risk contribution, drift against policy. Each stored figure carries the
  time it was computed and the code version that computed it.
- **Browser, not stored:** pure view transforms: formatting, sorting, filtering, switching a chart between absolute
  and percentage.

The test: would I ever need to answer "what was this number on the 14th, and why?" If yes, it is computed once on the
server. The API runs as Vercel functions in the same repository as the web app; it moves to a separate service only if
that stops being enough.

## D-005 · 2026-12-08 · One canonical currency: GBP

Every monetary value is stored with its native amount, its currency and the exchange rate used, with the GBP value
generated from them. Money is `numeric`, never `float`, in Postgres; `Decimal`, never `float`, in Python. Storing the
rate is what lets currency movement be separated from performance on dollar holdings.

## D-006 · 2026-12-08 · Time

1. Store UTC, always, with an explicit timezone (`timestamptz`).
2. Display in Europe/London, converted once at the edge.
3. Trading days are not calendar days. The collector uses a per-exchange trading calendar (for example the
   `exchange_calendars` Python package, with XLON for London and XNYS for New York) so that a 252-day window really
   covers 252 trading days, and weekends do not dilute volatility.

## D-007 · 2026-12-08 · The home screen question

"The home screen answers the question: **am I inside my policy?**" The overview leads with the verdict ("In policy" or
"2 breaches"), then each breach as a sentence, and only then portfolio value as a secondary figure.

## D-008 · 2026-12-08 · Non-goals

No order placement, no real-time data, no multi-user, no price prediction or signals, and nothing whose value depends
on daily checking. The full list is in the README. The last one is the hardest to hold: engagement is exactly what
would make this tool harmful.

## D-009 · 2026-12-08 · Cadence, and what notifies (_proposed; confirm before step 17_)

- **Collection:** positions and cash every three hours on weekdays, 07:00 to 22:00 UTC (cron `0 7-22/3 * * 1-5`);
  daily closing prices and FX once a day at 22:30 UTC, after both the London and New York closes. Collection is
  silent.
- **Computation:** after every collection run. Silent.
- **Notification:** only on a policy breach (once per breach, not once per run) or a thesis-invalidating filing.
  Never on price moves or technical thresholds.
- **Review:** allocation on the first weekend of each month; everything quarterly.
- **Decision:** quarterly. A sale logged at emotional state 4 or 5 (on the journal's 1-to-5 scale) waits seven days
  before it counts as decided.

## D-010 · 2026-12-08 · Notification channel (_proposed; confirm before step 47_)

A Telegram bot (`TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`), because it is free, needs no email deliverability work, and
the guide's environment schema already allows for it. Email is the fallback.

## D-011 · 2026-12-08 · Data sources (_proposed; decide before step 15_)

- **Positions and cash:** the Trading 212 public API with a **read-only** key. The API is in beta, so the first run
  stores the raw payload and every field is checked by hand before anything depends on it.
- **FX:** ECB reference rates (free, daily; available through services such as Frankfurter). To be confirmed at
  step 15.
- **Daily prices:** open. Candidates to compare on coverage of London-listed tickers, history depth, rate limits and
  terms: Tiingo, EODHD, Alpha Vantage, Twelve Data. Whatever is chosen, its name goes in `prices.source`.
- **Filings (F11):** SEC EDGAR for US companies; Companies House filing history for UK companies. See the F11 cut
  candidate in the README.

## D-012 · 2026-12-08 · Temporary home in the portfolio repository

The guide asks for a separate `isa-platform` repository. Until one exists, Phase 0 lives in `isa-platform/` inside the
portfolio repository on a feature branch. It shares nothing with the portfolio code, so moving it is a copy plus
`git mv`, and it should move **before Phase 1**: the workspace, CI and secrets in Phase 1 should not be mixed into the
portfolio's build and deploy.

## Open questions for Sumon

Needed before the step named. Nothing here should be guessed.

| Question                                                                                                                                                                                             | Needed by      |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Create the `isa-platform` repository on GitHub (empty) so Phase 1 can start there                                                                                                                    | Step 8         |
| Rewrite "What it is for" and "What it will never do" in your own words                                                                                                                               | Before Phase 1 |
| Keep or cut each requirement (README, Cuts)                                                                                                                                                          | Before Phase 1 |
| Policy limits: max position at cost (%), max position after growth (%), max sector (%), max satellites in total (%), max satellite count, minimum position (£), rebalancing band (percentage points) | Step 14        |
| Target weight for each holding, and which holdings are core and which are satellites                                                                                                                 | Step 14        |
| Supabase or Neon                                                                                                                                                                                     | Step 13        |
| Price data source (D-011)                                                                                                                                                                            | Step 15        |
| Confirm the collection schedule and the emotional-state threshold (D-009)                                                                                                                            | Step 17        |
| Confirm Telegram for notifications (D-010)                                                                                                                                                           | Step 47        |
