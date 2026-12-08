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

A Telegram bot (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`), because it is free, needs no email deliverability work, and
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

## D-012 · 2026-12-08 · Temporary home in the portfolio repository (_moved: now `isa-portfolio`_)

**Update, Phase 6:** moved to its own repository, `isa-portfolio` (the name Sumon chose), with its history, by
`git subtree split`. Its scheduled workflows (Collect, Watchdog, Backup, Integrity, Deploy) run only when the
repository variable `ISA_LIVE` is `true`, so they wait rather than fail every hour until the secrets exist.
The original notes follow.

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

## D-020 · 2026-12-08 · The design brief (_draft; replace with your own references_)

The guide's analysis of five reference interfaces (three light mobile investing apps, two dark analytical dashboards)
is adopted as a starting point. Step 21 asks you to collect five interfaces **you** admire and redo the analysis;
until then, this is the brief every design decision is tested against:

> A light, restrained, off-white interface with one non-semantic accent, orange. Green and red are reserved for
> performance and mean nothing else. A serif is used once per screen. Section markers are letterspaced uppercase
> micro-labels. Cards have fixed heights and carry their own sparklines. Each screen has one hero figure answering
> one question. Depth comes from surface inversion, not shadow. Motion only between states.

Taken from the dark dashboards: the single-number verdict, dense stat rows, risk as a labelled list, several panels on
one time axis. Taken from the light apps: the whole visual language. Deliberately absent, as in all five references:
pie charts, dual axes, a number on every data point, gridlines on sparklines, and visible shadow.

To redo it: for each of your five references, list what it puts on screen and, separately, how it looks; then what
they share, where they split and what none of them do. Rewrite the quoted brief in your own words.

## D-021 · 2026-12-08 · Corrections to the guide's palette, found by validating it

The guide says to run its palette through a contrast and colour-blindness validator before shipping, because
removing orange from a validated sequence breaks its guarantee. `packages/ui/src/tokens.test.ts` now does that on
every test run (WCAG contrast; Machado 2009 simulation of protan, deutan and tritan vision; OKLab distance). The
guide's values failed 15 checks. Changes, each as small as the check allowed:

- **Series order and four shades.** In dark mode, the guide's slots 2 and 4 (aqua, magenta) were indistinguishable
  for deuteranopes (ΔE 0.4) and slots 1 and 3 (blue, violet) for protanopes (1.4). The new order is blue, magenta,
  violet, aqua, then yellow, green, red; the first four shades were adjusted in lightness (hue moved at most 10°).
  The worst pair among the first four is now ΔE 12.0 in light mode (was 4.4) and 17.2 in dark (was 0.4), for all
  four kinds of vision. Red and green stay in slots 6 and 7, so a two-line chart never looks like gain and loss,
  and yellow left the first four because it sat 6.6 from the orange accent.
- **Slots that still need direct labels:** light-mode slots 2 (magenta, 2.6:1) and 5 (yellow, 2.1:1).
  `SERIES_NEEDS_DIRECT_LABEL` lists them and the test fails if the list and the contrast disagree.
- **Focus ring:** the orange accent is 2.4:1 on white, below the 3:1 a focus indicator needs. New `--focus` token:
  the deep accent (6.6:1) in light mode, the accent in dark. The selected-tab marker uses it too.
- **Text on the accent:** new `--on-accent`; white on the orange is 2.4:1, dark ink is 7.1:1.
- **`--up`** darkened slightly (4.44:1 on its pill background, now 4.7) and **`--warn`** darkened (3.6:1 on white,
  now 5.1). Dark-mode semantic values were already fine.
- **`--ink-tertiary`** fails text contrast in both themes (the guide notes this). It is kept for decoration and
  disabled controls only; `npm run lint` fails if it is used as a text colour anywhere else.
- **Added:** sequential and diverging scales (the guide describes them but gives no values), checked for
  lightness order and a grey midpoint; fixed-height and layout tokens (`--h-*`, `--grid-min`, `--content-max`).

## D-022 · 2026-12-08 · How the design system is styled

- `packages/ui` ships plain CSS that uses only tokens (`tokens.css`, `base.css`, `components.css`), so a component
  cannot contain an off-scale value. Base and components sit in the cascade layers Tailwind uses, so utilities in
  the app can override them.
- Apps use Tailwind v4 through `@isa/ui/theme.css`, with the default palette switched off: only token colours
  exist. `scripts/check-tokens.mjs` (part of `npm run lint`) rejects colour literals outside `tokens.css`, the
  tertiary ink as text, literal lengths in CSS, and spacing utilities outside the nine-value set.
- Fonts are self-hosted (Inter Variable, Instrument Serif); nothing loads from a third-party font service.
- Dark mode follows the system unless chosen; an inline script in `index.html` sets it before the first paint.

## D-023 · 2026-12-08 · Component library scope in Phase 2

Built in Storybook with all four states (loading, empty, error, ready) where they apply: tokens, card, tile,
divider, stat tile, skeleton, empty and error states, sparkline, delta pill, badge, status dot, button,
segmented control, tabs, chip, tooltip, disclosure, animated hero figure, and the page shell (bottom tab bar under
640px, sidebar over 1024px). Deliberately deferred, as the guide advises: the **data table** until it can be wired
to live API data (Phase 3), and the **chart primitives** (Phase 4). `npm run test:a11y` checks every story in
both themes at phone width with axe (WCAG 2.2 AA) and fails if a loading state moves any card.

## D-024 · 2026-12-08 · One added read endpoint, and the write endpoints the forms need

- **`GET /api/watchlist`** is the one read endpoint beyond the guide's six. The guide lists six endpoints but seven
  screens, and "is anything near my maximum buy price?" is not answerable from any endpoint that describes what is
  held. The allocation endpoint now also returns the policy's limits, targets and pending versions, so Settings
  needs no endpoint of its own.
- **Writes**, for the three screens the guide says have forms: `POST /api/journal`, `POST /api/journal/:id/reconsider`,
  `POST /api/journal/:id/review`, `POST /api/policy`, `PUT` and `DELETE /api/watchlist/:ticker`. Each is validated
  twice with the same Zod schema (`packages/domain/src/inputs.ts`): on blur in the form, and again on the server.
- Writes accept only `application/json`, which a cross-site form cannot send without a preflight; with the
  `sameSite=strict` session cookie, that is the CSRF defence.
- A policy is never edited: a new version is proposed, and the 14-day cooling period is checked in the API (with a
  readable message naming the earliest date) as well as by the database constraint.
- Migration 0002 stores the journal's reconsideration beside the original answers, and review completion per
  review, so recording the 6-month review does not hide the 12-month one.

## D-025 · 2026-12-08 · Price ranges count trading days; ALL means since first held

Corrected from Phase 1, which used calendar days. Following the guide (chapter 19): 1M is the last 21 trading days,
3M 63, 6M 126, 1Y 252, 5Y 1,260, so a window keeps its length across holidays. `ALL` (renamed from `MAX`) starts
on the date the instrument was first held (earliest transaction or snapshot): five years of price for a holding
bought in March would imply a return that was never earned. A watched instrument that was never held shows its full
history.

## D-026 · 2026-12-08 · Phase 3 interface decisions

- **Charts are Phase 4.** Until then the holding detail shows an interim sparkline with the range's high, low and
  moving averages, plus the full table view; allocation, risk and correlation are tables. Every chart in Phase 4
  keeps these tables as its accessible equivalent.
- **Policy statuses are never green or red.** "Within band", "In policy" and drift are policy facts, not
  performance: neutral when fine, warning colour when not.
- **Seven screens on a phone:** the bottom tab bar scrolls sideways and keeps the current screen in view, rather
  than hiding screens behind a "More" menu.
- **The stale banner** reads the freshest `meta` among cached queries, so it reflects whatever the current screen
  loaded. The journal is written by hand, so it never reports stale.
- **Settings' policy preview** separates breaches a change would create from ones that already exist, using the same
  `evaluatePolicy` the compute job runs.
- **Bundle:** 160 KB gzipped initial JavaScript (budget N3: 250 KB); Risk and Holding detail load on demand.

## D-027 · 2026-12-08 · Phase 4 chart decisions

- **One toolkit, our own primitives.** visx draws; `packages/ui/src/charts` composes it into `ChartFrame` (fixed
  height, the four data states, a generated text label on `role="img"`, the table behind "View as table"),
  `TimeChart` (measured margins, crosshair, tooltip, keyboard) and the charts built from them. Every chart keeps its
  Phase 3 table as its accessible equivalent.
- **Where this departs from the guide's chart specs, and why:**
  - Tick labels use `--ink-secondary`, not tertiary: tertiary fails 4.5:1 at 11px.
  - The area under the price line is ink at 5%, not the accent: the accent means focus and selection.
  - Light `--seq-4` is darkened from `#4d86d6` to `#3a74c6` so white labels on it reach 4.5:1. `tokens.test.ts`
    now checks every label against the fill it sits on.
  - The return histogram uses overlapping 21-trading-day returns of today's holdings: the series the expected
    shortfall is computed from, so the cut line and the headline figure agree.
  - A holding's drawdown is computed in the browser from the closes shown (a display transform, no new
    endpoint). The portfolio's comes from the risk endpoint, which now also returns the index it is drawn from.
  - Exposure: bars by domicile on Allocation, labelled as where each fund is registered, not look-through
    exposure. The hex cartogram sits beside the bars in Storybook for the "show someone" test; it joins the app
    only if it reads better.
  - Deferred: small multiples of every holding and the moving-average scatter. Both need every holding's history
    at once, which today means one request per holding; they wait for a history endpoint.
- **Interaction.** Price and drawdown share a crosshair, as do the two history charts on Risk. Arrow keys, Home,
  End and Escape move along any time chart, announced in a live region. The brush on the holding page zooms; the
  window is kept in the URL (`from`, `to`), redrawn on the strip when a shared link opens, and reset by a click.
  Holdings compares up to four holdings indexed to 100 (`compare` in the URL; the other chips are disabled at
  four). Highlighting a series dims the rest without changing the scale. Drift bars and risk-stack segments
  cross-filter through `ticker`.
- **Performance (requirement N4: a filter change re-renders in under 16ms).** Measured from click to DOM
  commit on the production build: 5ms for a cross-filter on Risk, 15ms median with the CPU slowed 4×; the
  crosshair on five years of daily prices, 6ms slowed 4×. What it took: LTTB to about one point per pixel for
  drawing only (tables and maths use every point); memoised scales; a stable data state on Risk with `memo` on
  the charts that ignore the selection; and disclosures that render nothing until first opened (behind the risk
  history sat a 2,500-row table, rebuilt on every click: 50ms in development before, 17ms after).
- **Bundle (N3).** Every screen with a chart loads on demand, and `@isa/ui` declares
  `sideEffects: ["**/*.css"]` so unused chart code is dropped from the entry: 150 KB gzipped initial JavaScript
  (202 KB before, with every chart in it), 7 KB CSS, largest on-demand chunk 15 KB. `npm run check:bundle`
  enforces 250 KB, 30 KB and 100 KB in CI.
- **Found and fixed while wiring:** a closed disclosure was zero height but still in the tab order (28 hidden tab
  stops on Risk); it is now inert and hidden, with a test. A quick drag on the brush counted as a click and reset
  the zoom. A bar label could overflow a short bar; labels now go inside only when they measure as fitting.
- **Stress scenarios** (the guide's fifth risk item) are not built: they need a choice of scenarios, below.

## D-028 · 2026-12-08 · Phase 5: hardening

**Testing (step 43).** The formula tests from Phase 1 already covered the worked examples and all seven invariants,
so this step tested the places formulas meet data: edge-case portfolios end to end (one holding at 100%, a fund
that never moves, a holding bought last week, one sold to zero), ingestion's partial failures, visual regression of
every chart story, and one end-to-end test. Two real bugs, both fixed with tests:

- A holding that never moves (a stable-NAV money-market fund) has an undefined correlation (0/0). Postgres returns
  null; the API passed it on under a type that promised a number, and the heatmap crashed at `toFixed()`. The
  contract now says `rho: number | null`, values are clamped to [−1, 1], and the heatmap and table show a dash
  that explains itself.
- Postgres's `numeric` accepts `'NaN'` and orders it above every number, so `check (close_native > 0)` let a NaN
  price through, and `close_gbp` became NaN with it. Migration 0003 refuses NaN in every numeric column, and a
  schema test fails if a future numeric column lacks the check.

**Accessibility (step 44).** axe on every screen, both themes, desktop and phone, with every table opened; a
scripted keyboard walk of every screen (everything reachable, focus always visible, skip link first, no trap);
reflow at 640 and 320 px; reduced motion; greyscale; the accessibility tree of the overview. Fixed: the date field
had no focus ring (Chrome focuses its inner segments, where `:focus-visible` never matches); following a link left
focus on the link with no new title; a doubled "Holdings" region. A real screen reader pass is still yours to do.

**Security and integrity (step 45).**

- Sign-in is throttled per client in the database (ten failures in fifteen minutes), because a fixed delay does
  nothing against parallel requests to serverless functions. Client addresses are stored only as hashes.
- Error tracking is Sentry, off unless a DSN is set. In the browser it loads on demand (22 KB, after cutting the
  full SDK's 149 KB to the three integrations needed); in the collector it never captures stack-frame variables.
  Both scrub cookies, auth headers, request bodies, the user and every secret value before sending.
- npm audit and pip-audit fail CI on high-severity issues; Dependabot batches updates weekly once the repository
  is its own; `npm run audit:history` scanned every commit for credential-shaped strings (none).
- A monthly integrity check reports sample rows beside real ones, runs that never finished, the broker's total
  against ours (surfaced, never resolved by preferring one), shares that do not sum to one, gaps, and jumps that
  look like unadjusted splits. Anything found becomes an alert.
- Backups: weekly `pg_dump`, restored into a throwaway Postgres and queried before it is kept, then encrypted.
  Verified locally: a dump restored and answered a query.
- Demo mode is the sample database (`npm run demo`), labelled "Sample data" on every screen.

**Deployment (step 46).** Found: no API function could load on Vercel. Vercel compiles each file separately into
ES modules with extensionless imports (Node refuses them) and does not ship the workspace packages' TypeScript
sources; the dev server resolved both, so it never showed. Each function is now bundled with esbuild into
Vercel's prebuilt output format, with a Content Security Policy that hashes the one inline script from the built
page. CI runs the end-to-end test and the audit against those artifacts. Neon rather than Supabase, for branching:
every pull request gets a branch database and a preview. Production deploys after CI passes on `main`, migrating
first; migrations are expand-only, so an application rollback never needs a database one.

**Observability (step 47).**

- `GET /api/health` is a 503 when nothing is collected, when the data is behind schedule, or after two failed
  collections in a row; timestamps and counts only, no session.
- Notification rules follow the guide's asymmetry: success never notifies, one failure is not news, two in a row
  is. Collect retries a failed run once after ten minutes, so a revoked key fails twice and is reported within
  the hour. "Data out of date" fires twelve hours past schedule, not twelve hours old, so a weekend is not an
  alert. An hourly watchdog sends alerts even when Collect itself stops running.
- The banner says "Collection is failing" after two failures, before the data is old enough to count as stale.
- Self-observation: screen openings and alerts per rule, in the database, shown on Settings, never sent anywhere.

**Gate 3 (step 48)** is answered by `npm run gate3`: every scheduled slot checked against the run log and the
snapshots, and the longest time behind schedule measured. It passes when every weekday has data and the data was
never twelve hours behind.

## D-029 · 2026-12-08 · Phase 6: the app on a phone, scaling, and the publication held back

**What strains (step 50), measured** with `npm run bench:scale` on ten years of daily prices:

| Holdings | Price rows | Correlation refresh | Compute job | Overview          | Risk  |
| -------- | ---------- | ------------------- | ----------- | ----------------- | ----- |
| 5        | 12,600     | 8 ms                | 64 ms       | 7 ms              | 6 ms  |
| 20       | 50,400     | 60 ms               | 177 ms      | 21 ms             | 6 ms  |
| 50       | 126,000    | 238 ms              | 638 ms      | 46 ms             | 9 ms  |
| 100      | 252,000    | 945 ms              | 1,399 ms    | 63 ms, then 11 ms | 12 ms |

The correlation refresh grows with the square of the holding count, as the guide predicts, and is under a second at
100; it now runs `concurrently`, so the risk screen reads the old matrix while the new one builds. The overview was
the one endpoint that grew: it ranked every holding's whole history to keep 30 closes. It now reads 30 rows per
holding through the primary key (63 ms to 11 ms at 100).

Found by running the screens at 50 holdings, and fixed:

- **Shares of risk can be negative.** A holding that moves against the rest offsets risk, and the others' shares
  sum to more than 100%; the stacked bar ran off its edge. It now shows "risk added", scaled to its own total, and
  the legend names the offsetting holdings and says by how much they cancel.
- **"A bad month costs about −£13,033."** When even the worst 5% of periods were gains (a cash-like portfolio, a
  short calm record), the screen now says "Even a bad month gained about £13,033" and warns that the record, not
  the portfolio, is what is unusual.
- **Axis labels repeated** ("−0%, −0%, −1%") on shallow ranges: ticks now carry the decimals their step needs.
- **The correlation matrix** turns its column labels on their side when they no longer fit, and scrolls inside
  its card when it is wider than a phone; its height depends only on the holdings, so nothing shifts.
- **The overview lists the ten largest** holdings and links to the rest: the limit that binds first as a portfolio
  grows is attention.

**When to revisit:** correlation refresh above five seconds, or more than about 100 holdings (precompute a summary
instead of a matrix); any endpoint above 100 ms against the real database (look for a query scanning history);
data growth never (ten years of 100 holdings is a quarter of a million rows). The guide's table stands: visx and
a single user, never; server rendering, only for something public; monorepo tooling, past three packages or slow
builds.

**The app on a phone (step 49).** A manifest and a service worker make the instrument installable. The shell is
precached and served cache-first, versioned by the build, so a deploy is a new worker; page navigations try the
network first. Data is network-first: offline, the last copy is shown under "You are offline, showing the copy
saved at …", and a copy older than 24 hours is deleted rather than shown. The session check is kept only while it
says "signed in"; signing out deletes every saved copy. Push notifications stay with Telegram: they work without
the app open, and a web push service would be a second channel to maintain. Found while testing it:

- **Sign-out did not leave the screen.** It cleared the query cache and then set "signed out" on a new entry the
  shell was not watching. That was Phase 3 code; nothing had tested sign-out end to end.
- **The browser's own cache served the portfolio for a minute after sign-out** (`private, max-age=60`). The
  worker now revalidates every API request with the server, so a signed-out request gets the 401 it should.

**The publication (step 49) is not built, deliberately.** The guide's test comes first: three complete articles
as plain documents. docs/PUBLICATION.md has three briefs drawn from the instrument's charts, with the figures
computed by the domain functions, and the rules for the site once the articles exist. Writing them is the test,
so it is not done for you.

## Open questions for Sumon

Needed before the step named. Nothing here should be guessed.

| Question                                                                                                                                                                                                    | Needed by     |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| Create the `isa-platform` repository on GitHub (empty) and move this folder there (D-012)                                                                                                                   | Before Gate 1 |
| Rewrite "What it is for" and "What it will never do" in your own words                                                                                                                                      | Any time      |
| Keep or cut each requirement (README, Cuts)                                                                                                                                                                 | Any time      |
| Your policy limits, as percentages: max position at cost, max position after growth, max sector, max satellites in total, max satellite count, minimum position (£), rebalancing band                       | Before Gate 1 |
| Target weight for each holding, and which are core and which are satellites                                                                                                                                 | Before Gate 1 |
| Confirm the core–satellite semantics (D-016)                                                                                                                                                                | Before Gate 1 |
| A Neon project (D-028 chooses Neon for branch databases), then its database URL saved as a secret                                                                                                           | Before Gate 1 |
| A read-only Trading 212 API key and secret, saved as secrets (never pasted in chat)                                                                                                                         | Before Gate 1 |
| Price data source (D-011)                                                                                                                                                                                   | Before Gate 1 |
| Gate 2: show the Overview to someone new and time the answer to "Is anything wrong here?" (overdue: Phases 4 and 5 went ahead without it)                                                                   | Before Gate 3 |
| Stress scenarios: which ones (for example a 2020-style equity fall, a 2022-style fall in bonds and equities together, a 10% move in sterling), and replayed from history or applied as fixed shocks (D-027) | Any time      |
| Collect five reference interfaces and rewrite the design brief (D-020)                                                                                                                                      | Any time      |
| Confirm Telegram for notifications (D-010), then create the bot and save its token and your chat id as secrets                                                                                              | Before Gate 3 |
| The accounts in docs/DEPLOY.md: Vercel, Neon, an uptime monitor, optionally Sentry; then run the three one-off checks there                                                                                 | Before Gate 3 |
| Ten minutes with a screen reader on the Overview (VoiceOver or NVDA): do the labels make sense?                                                                                                             | Any time      |
| Write the three articles in docs/PUBLICATION.md; the site is built only once they exist (D-029)                                                                                                             | Any time      |
| Install the app on your phone from the deployed site, use it for a month, then list what it cannot do that you want                                                                                         | After deploy  |
