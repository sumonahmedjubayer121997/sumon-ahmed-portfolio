# ISA Platform

A personal investment instrument for one UK Stocks and Shares ISA, built by following _Building an Investment Data
Platform_. Phase 6 adds a public data-visualisation publication fed by it.

> **Status: all six phases built as far as code can go; Gates 1, 2 and 3 not yet passed.** The data layer, the
> design system, the seven screens and their charts, the hardening, the installable app and a scaling review exist
> and are tested. What remains needs you: credentials and a price provider (Gate 1), a stranger (Gate 2, overdue),
> the accounts in [docs/DEPLOY.md](docs/DEPLOY.md) and a month untouched (Gate 3), and three articles before the
> publication is built ([docs/PUBLICATION.md](docs/PUBLICATION.md)). See [What finished means](#what-finished-means).
>
> **Where this lives:** its own repository, `isa-portfolio` (D-012). The scheduled workflows there wait for the
> repository variable `ISA_LIVE=true`, set once the secrets in [docs/DEPLOY.md](docs/DEPLOY.md) are in place.

**Draft notice.** The two paragraphs below and the requirement cuts were drafted from the guide. Rewrite them in your
own words: the guide treats them as yours, and you will refer back to them every time you want to add something.

## What it is for

This is a personal instrument for one UK Stocks and Shares ISA. It collects my positions and prices on a schedule,
measures them against an investment policy I wrote down, and computes risk properly: volatility, correlation, drawdown
and how much each holding contributes to the whole. Every number it shows can be traced back to the stored data and the
formula that produced it. Its main screen answers one question: am I inside my policy? When that answer changes it
tells me once, and otherwise it stays quiet.

## What it will never do

It will never place an order: the broker key is read-only, so the system cannot trade. It will not show real-time
prices, predict prices, or give buy and sell signals. It is for one person, and it will never have accounts, sharing or
social features. It will not notify me about price moves, only about policy breaches and events that change what a
company is. Nothing in it should depend on me opening it every day.

## The question the home screen answers

**Am I inside my policy?**

It has a yes or no answer, it changes rarely, and when it changes there is something to do. Portfolio value is a
secondary figure, never the headline.

## Non-goals

- No order placement, ever. The broker API key is read-scoped.
- No real-time data. The collection interval is a product decision, not a limitation.
- No multi-user, no sharing, no social features.
- No price prediction, no buy or sell signals.
- No feature whose value depends on me looking at the site daily.

## How often it speaks

Five cadences that look like one. The database should be busy; the phone should be almost silent.

| Layer        | Interval                                          | Speaks?                 |
| ------------ | ------------------------------------------------- | ----------------------- |
| Collection   | Every few hours (proposed schedule in D-009)      | Silent                  |
| Computation  | Every collection run                              | Silent                  |
| Notification | Only on a policy breach or a filing event         | Rare by construction    |
| Review       | Allocation monthly, everything quarterly          | On the dashboard only   |
| Decision     | Quarterly, plus a seven-day cooling rule on sales | Enforced by the journal |

**Worth an interruption:** a policy breach (a position over its cap by value or by cost, a sector over its ceiling, a
holding below the minimum size, drift outside the rebalancing band), or a thesis-invalidating filing (late-filing
notice, restatement, material weakness in internal controls, auditor change, dividend suspension).

**Never reaches the phone:** price-move thresholds, technical thresholds (RSI, moving-average crossings), daily
summaries. These belong on the dashboard as context and nowhere else.

## Requirements

### Functional

| Ref | Requirement                                                           | Phase |
| --- | --------------------------------------------------------------------- | ----- |
| F1  | Collect positions and cash from the broker on a schedule              | 1     |
| F2  | Collect daily prices for every held and watched instrument            | 1     |
| F3  | Store policy limits and target weights as versioned data              | 1     |
| F4  | Compute weights, drift and band status on every run                   | 1     |
| F5  | Compute volatility, correlation, drawdown and risk contribution daily | 1     |
| F6  | Expose one endpoint per screen                                        | 1     |
| F7  | Render seven screens, responsive from 360px upward                    | 3     |
| F8  | Every chart has loading, empty and error states                       | 3     |
| F9  | Filters and ranges are held in the URL                                | 3     |
| F10 | Every chart has a table view and an accessible label                  | 4     |
| F11 | Notify on policy breach and on filing events only                     | 5     |
| F12 | Record a decision journal entry with a review date                    | 5     |
| F13 | Enforce a seven-day wait on sales logged at high emotional state      | 5     |

### Non-functional

| Ref | Requirement                                                     |
| --- | --------------------------------------------------------------- |
| N1  | Every displayed number traceable to stored inputs               |
| N2  | Largest contentful paint under 2.5s on a throttled connection   |
| N3  | Initial JavaScript under 250KB compressed                       |
| N4  | Chart re-render on filter change under 16ms                     |
| N5  | WCAG 2.2 AA: contrast, focus, keyboard, no colour-only meaning  |
| N6  | Ingestion idempotent; reruns cannot duplicate rows              |
| N7  | Ingestion failure visible within one hour                       |
| N8  | No secret in the repository, the client bundle, or the database |
| N9  | Broker credentials read-scoped; the system cannot trade         |

N1 is the one to defend hardest: any figure on screen can be opened to show the rows and the arithmetic behind it.

### Cuts

None made yet. Deciding what to cut is yours. Two candidates, with the reason each might go:

- **F11, filing events only (keep policy breaches).** Filing alerts need a second data source. US holdings have SEC
  EDGAR (free). UK holdings have Companies House filing history (free), but market announcements (RNS) have no free
  feed. If no source covers what you hold, defer this half rather than build a weak version.
- **F2, "watched" instruments.** If you do not keep a watchlist, cut the watchlist and its screen, and collect prices
  for held instruments only.

Every N row stays: each one can be tested, and together they define the difference between an instrument and a
dashboard.

## The three gates

A gate is answered from evidence, not from my opinion of my own work. Nothing moves on until it is ticked.

- [ ] **Gate 1, after Phase 1.** Positions and prices land on a schedule with no manual step; twenty consecutive runs
      without intervention; no duplicate rows; no timezone drift.
- [ ] **Gate 2, after Phase 3.** A stranger, shown the overview and asked "is anything wrong here?", answers correctly
      within ten seconds.
- [ ] **Gate 3, after Phase 5.** A month runs untouched, I can prove it from the data rather than from memory, and a
      deliberate break produces a notification within the hour.

## What "done" means

The instrument is done when all of these are true. Not how many charts it has, how it looks, or how often I use it.

- [ ] It collects positions and prices on a schedule with no manual step.
- [ ] Every number in the formula reference is computed from stored raw data, not typed.
- [ ] Every computed number can be traced to its inputs on screen.
- [ ] Policy limits live in the database, and a breach generates exactly one notification.
- [ ] It runs for a month without me touching it, and I notice if it stops.
- [ ] A stranger looking at the main screen can say, within ten seconds, whether anything is wrong.

## Build plan

Seven phases, fifty steps. The full plan, with a "done when" test per step, is in the _50-Step Build Plan_ PDF.

| Phase | Steps | Delivers                                                       | Realistic time            |
| ----- | ----- | -------------------------------------------------------------- | ------------------------- |
| 0     | 1-7   | Decisions, non-goals, requirements (this document)             | One evening               |
| 1     | 8-20  | Workspace, schema, ingestion, formula engine, API; Gate 1      | Two to three weekends     |
| 2     | 21-27 | Design tokens and a component library                          | One to two weeks          |
| 3     | 28-34 | Shell, routing, state and the seven screens; Gate 2            | Two to three weeks        |
| 4     | 35-42 | Every chart, map and interaction                               | Two to four months        |
| 5     | 43-48 | Tests, accessibility, security, deployment, monitoring; Gate 3 | One weekend, then ongoing |
| 6     | 49-50 | Publication, mobile, scaling                                   | Open-ended                |

## Phase 1 status

| Ref | Requirement                                   | Status                                                                                          |
| --- | --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| F1  | Collect positions and cash on a schedule      | Built and tested; needs a read-only Trading 212 key; fields to confirm on the first run (D-011) |
| F2  | Daily prices for held and watched instruments | Collector, backfill and FX built; **no price provider chosen yet** (D-011)                      |
| F3  | Policy and targets as versioned data          | Built, with the 14-day cooling constraint                                                       |
| F4  | Weights, drift and band status on every run   | Built (`npm run compute`)                                                                       |
| F5  | Volatility, correlation, drawdown, risk share | Built, plus expected shortfall in pounds (D-015)                                                |
| F6  | One endpoint per screen                       | Built: overview, holdings, holdings/:ticker, risk, allocation, journal                          |
| N6  | Ingestion idempotent                          | Tested: three identical runs write rows once                                                    |
| N7  | Ingestion failure visible within one hour     | Every run is logged in `ingest_runs`; notifications arrive in Phase 5                           |
| N8  | No secret in the repository or client bundle  | `.env` ignored; `npm run lint` fails on secrets in client code                                  |
| N9  | The system cannot trade                       | The broker client sends GET requests only; the key must be read-only                            |

## Phase 2 status

| Step | What                        | Where                                                                                 |
| ---- | --------------------------- | ------------------------------------------------------------------------------------- |
| 21   | Design brief                | `docs/DECISIONS.md` D-020 (draft until you redo it with your own five references)     |
| 22   | Colour tokens               | `packages/ui/src/styles/tokens.css`, validated by `tokens.test.ts` (D-021)            |
| 23   | Typography                  | Inter and Instrument Serif, self-hosted; `.micro`, `.tabular`, the type scale         |
| 24   | Layout, space, depth        | Page shell, grid, fixed-height cards and matching skeletons; no layout shift (tested) |
| 25   | Component library           | `packages/ui`, every component in Storybook with its four states                      |
| 26   | Accessibility in primitives | Focus ring, 44px targets, Radix keyboard behaviour; axe on every story, both themes   |
| 27   | Motion                      | Animated hero figure and the disclosure transition, both off under reduced motion     |

Browse it with `npm run storybook` (http://localhost:6006), or check it with
`npm run build-storybook && npm run test:a11y`.

## Phase 3 status

| Step | What                        | Where                                                                                          |
| ---- | --------------------------- | ---------------------------------------------------------------------------------------------- |
| 28   | Shell, routing, state       | React Router, TanStack Query with one key factory, per-card error boundaries, stale banner     |
| 29   | Overview                    | The verdict first; breaches as sentences (absent when none); value second; holdings; this week |
| 30   | Holdings, holding detail    | Sortable table (sort in the URL); position in both currencies, policy, risk, history, events   |
| 31   | Allocation, risk, watchlist | Drift by holding and theme; expected shortfall in pounds; watchlist with its form              |
| 32   | Journal                     | Entry form, reviews due, the seven-day reconsideration beside the original answers             |
| 33   | URL state and forms         | Range, sort and selection in the URL; cross-filtering on Risk; validate on blur, explicit save |
| 34   | **Gate 2**                  | **Not yet run**: it needs a stranger. Instructions below                                       |

Checked: axe on every screen in both themes (0 violations); a URL with sort, range and selection reproduces the same
view in a fresh browser; a failing endpoint shows a readable error in every card and keeps navigation working.

**Running Gate 2:** start the app with the sample data, sign in, open the Overview, and hand the screen to someone
who knows nothing about the project. Ask one question, "Is anything wrong here?", and time the answer. Ten seconds
or less, and correct (the sample portfolio has two breaches), passes. If they hesitate or ask what they are looking
at, the fix is almost never more information on the screen.

## Phase 4 status

| Step | What                    | Where                                                                                                        |
| ---- | ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| 35   | One chart, raw visx     | Storybook: Charts / Raw visx line chart, kept as the reference for what the primitives replace               |
| 36   | Chart primitives        | `ChartFrame`, `TimeChart`, axes, crosshair, tooltip, measured margins, keyboard, table view                  |
| 37   | Time series             | Price with moving averages; drawdown below the peak; holdings indexed to 100; brush zoom                     |
| 38   | Bars                    | Drift as diverging bars with the policy band; weight against share of risk, side by side                     |
| 39   | Correlation             | Clustered heatmap, lower triangle, five fixed bins on −1 to 1                                                |
| 40   | Distribution, exposure  | 21-day returns with the worst-5% cut and a normal overlay; exposure by domicile (hex cartogram in Storybook) |
| 41   | Charts in the screens   | Holdings, holding detail, allocation and risk; crosshair, zoom, compare, highlight, cross-filter             |
| 42   | Performance and budgets | 5ms filter change (N4), 150 KB initial JavaScript (N3), `npm run check:bundle` in CI                         |

Checked live against the sample data: 12 scripted interactions (shared crosshair, keyboard, brush zoom in the URL
and on a shared link, reset, table view, compare and its cap, highlight, cross-filter from bars and the risk stack);
axe on every screen in both themes (0 violations); no tab stop inside a closed panel; no console errors. Storybook:
49 stories in both themes, 0 failures. Decisions and departures from the guide: D-027.

## Phase 5 status

| Step | What                     | Where                                                                                              |
| ---- | ------------------------ | -------------------------------------------------------------------------------------------------- |
| 43   | Testing a numerical app  | Edge-case portfolios end to end, ingestion boundaries, visual regression, the one end-to-end test  |
| 44   | Accessibility audit      | `tests/audit`: axe with tables open, keyboard walk, reflow, reduced motion; fixes in D-028         |
| 45   | Security, data integrity | Sign-in throttle, scrubbed error tracking, audits, `npm run integrity`, tested backups, demo mode  |
| 46   | Deployment               | `npm run build:vercel` (prebuilt, bundled functions, CSP), previews on Neon branches, rollback     |
| 47   | Observability            | `/api/health`, the failing-collection banner, `npm run notify`, retry, watchdog, usage on Settings |
| 48   | **Gate 3**               | **Not yet run**: a month untouched, then `npm run gate3`. Set-up in docs/DEPLOY.md                 |

Found and fixed: a correlation that is undefined (a fund that never moves) crashed the heatmap; Postgres accepted
NaN prices despite a positive check; no API function could have loaded on Vercel; the date field had no focus
ring; following a link left focus behind. Checked: 246 TypeScript and 40 Python tests, 43 end-to-end and audit
checks against the deployment artifacts, 26 visual baselines, 50 Storybook stories in both themes, and a backup
restored into a scratch database. Decisions: D-028. What needs your accounts: [docs/DEPLOY.md](docs/DEPLOY.md).

## Phase 6 status

| Step | What                         | Where                                                                                          |
| ---- | ---------------------------- | ---------------------------------------------------------------------------------------------- |
| 49   | Publication                  | **Held**: three articles first (the guide's test). Briefs and figures in docs/PUBLICATION.md   |
| 49   | Mobile                       | Installable app: manifest, icons, a service worker; offline shows the last copy under a banner |
| 50   | Scaling, what finished means | `npm run bench:scale`; five fixes found at 50 holdings; the checklist below; D-029             |

Found and fixed: sign-out never left the screen (since Phase 3); the browser's cache served the portfolio for a
minute after sign-out; negative shares of risk overflowed their bar; a calm record read "a bad month costs about
−£13,033"; shallow axes repeated their labels; the overview ranked whole histories to draw 30-day lines. Checked:
251 TypeScript and 40 Python tests, 45 end-to-end, audit and offline checks against the deployment artifacts.

## What finished means

The six criteria from the guide's first chapter (and its last). When all six are ticked, stop building for a month
and only use it.

- [ ] **Collection runs with no manual step.** Built (Collect, every three hours, with a retry); runs once the
      repository has its secrets and `ISA_LIVE=true`.
- [x] **Every number in the formula reference is computed, not typed.** Every figure comes from `packages/domain`,
      tested against the worked examples and the seven invariants.
- [x] **Every number is traceable on screen to its inputs.** Every chart has its table; every response carries when
      it was collected, computed and by which code version.
- [ ] **Policy limits live in the database, and a breach notifies exactly once.** Both built and tested; the
      message needs the Telegram bot (D-010).
- [ ] **It runs a month untouched and you would notice if it stopped.** Gate 3: `npm run gate3` after the month.
- [ ] **A stranger reads the overview in ten seconds.** Gate 2: not yet run.

## Running it locally

Needs Node 22+, Python 3.12+ and Postgres 15+.

```bash
cp .env.example .env              # then fill in DATABASE_URL, APP_PASSWORD, SESSION_SECRET
npm install
python -m venv apps/collector/.venv && apps/collector/.venv/bin/pip install -r apps/collector/requirements-dev.txt

npm run db:migrate                # apply the schema
PATH=apps/collector/.venv/bin:$PATH npm run db:seed:sample   # synthetic data, labelled source = 'sample'
npm run compute                   # derived tables
npm run dev                       # app and API on http://localhost:5173
```

**If something does not work, run `npm run doctor` first.** It checks Node, `.env`, each variable, the database,
the schema and the data, in that order, and says how to fix the first problem. "The server is not set up" on the
sign-in screen means `.env` is missing or a variable is invalid; the message names which one. Restart `npm run dev`
after any change to `.env`.

Sign in with `curl -c jar -X POST -d '{"password":"…"}' localhost:5173/api/session`, then
`curl -b jar localhost:5173/api/overview`.

Checks, as CI runs them: `npm run lint`, `npm run typecheck`, `npm test` (set `TEST_DATABASE_URL` to a Postgres
server where the user can create databases), `npm run build -w apps/web && npm run check:bundle`,
`npm run test:e2e:prod` (the end-to-end test and audit against the deployment artifacts, on a database with the
sample data), `npm run build-storybook && npm run test:a11y && npm run test:visual`, and in `apps/collector`:
`ruff check .` and `pytest`.

Day to day: `npm run demo` (the app on sample data only, for screenshots), `npm run integrity`,
`npm run notify`, `npm run db:backup` and `npm run db:restore-check -- <file>`, `npm run gate3`.

| Path                | What it is                                                                                      |
| ------------------- | ----------------------------------------------------------------------------------------------- |
| `packages/domain`   | Types, branded units, every formula, policy rules, the API contract                             |
| `packages/db`       | Postgres client, migration runner, test helpers                                                 |
| `db/migrations`     | Numbered SQL migrations, each with its rollback                                                 |
| `apps/collector`    | Python: positions, cash, prices, FX into raw tables; backfill; sample seed                      |
| `apps/compute`      | TypeScript: derived tables, notifications, integrity checks, the Gate 3 report                  |
| `apps/web`          | Vite + React (screens and charts) and the API in `api/`                                         |
| `tests`             | Playwright: the end-to-end test, the accessibility audit, visual regression                     |
| `scripts`           | Build for Vercel, bundle budget, backups, demo mode, secret and history scans                   |
| `.github/workflows` | CI; collection, watchdog, backup, integrity and deploy (active once this is its own repository) |

## Working habits

- End every session with one line in [docs/PROGRESS.md](docs/PROGRESS.md): what was done, and the next concrete action.
- Never leave broken code on the main branch. Stash it or branch it.
- Record every non-obvious choice in [docs/DECISIONS.md](docs/DECISIONS.md), dated.

_This is a technical project, not financial advice._
