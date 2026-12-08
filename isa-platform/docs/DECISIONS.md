# Decisions

One entry per non-obvious choice, dated. Each is made once and not revisited without a reason, which goes in a new
entry rather than an edit.

Entries D-001 to D-012 were drafted on 2026-12-08 from the guide's recommendations (chapters 3 to 5); D-013 to
D-019 record choices made while building Phase 1. **Sumon: change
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

## D-009 · 2026-12-08 · Cadence, and what notifies (_proposed; confirm before Gate 1_)

- **Collection:** one job, every three hours on weekdays at minute 37 (07:37 to 22:37 UTC, cron
  `37 7-22/3 * * 1-5`; minute 37 because on-the-hour schedules queue on shared runners). Each run captures positions
  and cash, and fetches any closing prices missing for sessions that have already closed, so the 22:37 run picks
  up both the London and New York closes. Collection is silent. _Updated 2026-12-08 when the job was built._
- **Computation:** after every collection run. Silent.
- **Notification:** only on a policy breach (once per breach, not once per run) or a thesis-invalidating filing.
  Never on price moves or technical thresholds.
- **Review:** allocation on the first weekend of each month; everything quarterly.
- **Decision:** quarterly. A sale logged at emotional state 4 or 5 (on the journal's 1-to-5 scale) waits seven days
  before it counts as decided.

## D-010 · 2026-12-08 · Notification channel (_proposed; confirm before step 47_)

A Telegram bot (`TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID`), because it is free, needs no email deliverability work, and
the guide's environment schema already allows for it. Email is the fallback.

## D-011 · 2026-12-08 · Data sources (_prices still open; decide before Gate 1_)

- **Positions and cash:** the Trading 212 public API with a **read-only** key, sent as HTTP Basic (key as username,
  secret as password), per Trading 212's authentication documentation. The endpoint paths and field names in
  `apps/collector/collector/t212.py` (`/equity/portfolio`, `/equity/account/cash`,
  `/equity/metadata/instruments`) follow the API as I understood it; Trading 212's docs host was not reachable from
  the build environment, so **confirm them on the first real run**. The collector stores every raw payload in
  `raw_payloads` for exactly this reason.
- **FX:** ECB reference rates via Frankfurter (free, no key), implemented. GBP is 1 and GBX (pence) is 0.01, never
  fetched. A trading day without an ECB fix uses the latest earlier fix, at most seven days old.
- **Daily prices:** still open. Until chosen, every collect run records a readable failure for the price step
  instead of inventing numbers. Candidates to compare on London coverage, history depth, rate limits and terms:
  Tiingo, EODHD, Alpha Vantage, Twelve Data. The provider is one class implementing `PriceProvider` in
  `apps/collector/collector/prices.py`; its name goes in `prices.source`.
- **Filings (F11):** SEC EDGAR for US companies; Companies House filing history for UK companies. Phase 5.

## D-012 · 2026-12-08 · Temporary home in the portfolio repository

The guide asks for a separate `isa-platform` repository. Until one exists, the project lives in `isa-platform/`
inside the portfolio repository on a feature branch. It shares no code with the portfolio. Phase 1 went ahead here
at Sumon's request, so three things are arranged around the nesting and change when it moves:

- **CI** runs from a path-filtered copy at the portfolio root, `.github/workflows/isa-platform.yml`. It only
  triggers on changes under `isa-platform/`. Delete it after the move; `isa-platform/.github/workflows/ci.yml` takes
  over.
- **The scheduled collector** (`isa-platform/.github/workflows/collect.yml`) is inactive: GitHub only reads
  workflows at a repository root. It starts once the folder is its own repository with secrets set.
- **The pre-commit hook** is not installed (`npm run hooks:install` refuses while nested), because it would run on
  the portfolio's commits too.

Moving: copy the folder's contents to the root of the new repository (history can come along with
`git subtree split --prefix=isa-platform`), set the secrets, run `npm run hooks:install`.

## D-013 · 2026-12-08 · The collector ingests; TypeScript computes

The guide puts every formula in `packages/domain` (TypeScript) and also suggests pandas for indicator maths in the
Python collector. Doing both would implement formulas twice, which its own rule forbids. So the collector writes
raw tables only, and `apps/compute` (TypeScript, run straight after each collection) computes every derived table
from the domain package's formulas, with Postgres doing the correlation matrix. One implementation per formula.

## D-014 · 2026-12-08 · Corrections to the guide's schema

`db/migrations/0001_initial.sql` follows Appendix B, with these deliberate changes:

- **One percentage representation, in the database too.** Appendix B mixes whole percents (`numeric(5,2)` limits
  such as `10.00`) with fractions, the factor-of-100 trap Chapter 6 warns about. Every share, weight, rate and
  limit is now a decimal fraction, with check constraints that reject a value written as a whole percent. Columns
  are named for what they hold: `weight` not `weight_pct`, `drift` not `drift_pp`, `rebalance_band`, `target`,
  `mos_target`, `ocf`.
- **`metrics_daily` cannot have that primary key.** A primary key column is implicitly `not null`, so "a null
  instrument means the portfolio" was impossible. It is a `unique nulls not distinct` constraint instead (Postgres
  15+; Supabase and Neon qualify). `filings` had the same flaw with a null `item`, fixed the same way.
- **Added:** `cash_snapshots` (requirement F1 collects cash and the schema had nowhere for it), `raw_payloads`
  (the guide says to keep raw payloads for the first month), `instruments.exchange_calendar`, generated
  `prices.close_gbp` and `position_snapshots.value_gbp`, `ingest_runs.detail` and `code_version`, and two derived
  tables: `breaches_daily` (the verdict the overview reads) and `portfolio_index_daily` (the underwater series).
- **Pence:** London prices quoted in pence are stored as currency `GBX` with `fx_rate_to_gbp = 0.01`, so the
  stored rate does the conversion and pence can never be mistaken for pounds.
- **Correlation** uses log returns in pounds, and explicitly drops the null first return of each series (Appendix
  B's version counted it in `n`).

## D-015 · 2026-12-08 · How risk is computed

- Returns are daily log returns of prices **in pounds**: a sterling investor bears the currency risk too.
- Volatility, covariance and risk shares use the last 252 aligned trading days. With fewer than 200 returns the
  figure is stored as **null**, not as noise.
- **Expected shortfall** is historical simulation, never a normal distribution: the mean loss in the worst 5% of
  overlapping 21-trading-day windows, applied to today's value in pounds.
- Portfolio history (the underwater chart, expected shortfall) holds **today's holdings at today's weights**,
  rebalanced daily, back through their price history. Two known limits: it ignores what was actually held in the
  past, and London and New York close at different times, which slightly understates cross-market correlation.

## D-016 · 2026-12-08 · Policy semantics for core and satellites (_proposed; confirm before Gate 1_)

The guide defines core–satellite as "a diversified index core with a small sleeve of individual positions", but not
which limits apply to which. Implemented: **position caps (at cost and after growth) and the sector ceiling apply to
satellites**, because capping a global index fund at 10% would put every sensible portfolio in breach. Core holdings
are governed by their target and the rebalancing band. The minimum position size and the drift band apply to every
holding. A breach notifies once, when it first appears, not on every run while it persists. Change
`packages/domain/src/policy.ts` if your policy means something else.

## D-017 · 2026-12-08 · API shape

- Vercel functions in `apps/web/api/`, written as standard `Request → Response` handlers; the Vite dev server mounts
  the same files, so `npm run dev` serves the app and its API together.
- `NO_DATA` and `STALE_DATA` are **notices in a 200 response** (the system is working), carried in `meta.notice`.
  Errors are for broken states: `UNAUTHORISED` 401, `NOT_FOUND` 404, `UPSTREAM_DOWN` 503 (database unreachable),
  plus `BAD_REQUEST`, `METHOD_NOT_ALLOWED` and `INTERNAL`, added beyond the guide's list. Developer detail is logged on
  the server, never sent to the browser.
- One password, a 30-day HMAC-signed session cookie (`httpOnly`, `secure`, `sameSite=strict`), and a fixed 400 ms
  delay on a wrong password.

## D-018 · 2026-12-08 · Synthetic sample data, kept apart from real data

`npm run db:seed:sample` fills an empty development database with synthetic instruments (names ending
"(synthetic)"), ten years of prices, 30 days of snapshots, an illustrative policy and two journal entries, so the
API and later the screens can be built before real credentials exist. Every row has `source = 'sample'`. It refuses
to run against a database holding any real data, and the scheduled collector refuses the sample provider.

## D-019 · 2026-12-08 · Tool versions

TypeScript 5.9, not the newer 7.0 native compiler, because typescript-eslint's type-aware rules (the
no-floating-promises rule in particular) target the 5.x compiler API. Revisit when typescript-eslint supports 7.

## Open questions for Sumon

Needed before the step named. Nothing here should be guessed.

| Question                                                                                                                                                                              | Needed by     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Create the `isa-platform` repository on GitHub (empty) and move this folder there (D-012)                                                                                             | Before Gate 1 |
| Rewrite "What it is for" and "What it will never do" in your own words                                                                                                                | Any time      |
| Keep or cut each requirement (README, Cuts)                                                                                                                                           | Any time      |
| Your policy limits, as percentages: max position at cost, max position after growth, max sector, max satellites in total, max satellite count, minimum position (£), rebalancing band | Before Gate 1 |
| Target weight for each holding, and which are core and which are satellites                                                                                                           | Before Gate 1 |
| Confirm the core–satellite semantics (D-016)                                                                                                                                          | Before Gate 1 |
| Supabase or Neon, then a database URL saved as a secret                                                                                                                               | Before Gate 1 |
| A read-only Trading 212 API key and secret, saved as secrets (never pasted in chat)                                                                                                   | Before Gate 1 |
| Price data source (D-011)                                                                                                                                                             | Before Gate 1 |
| Confirm Telegram for notifications (D-010)                                                                                                                                            | Step 47       |
