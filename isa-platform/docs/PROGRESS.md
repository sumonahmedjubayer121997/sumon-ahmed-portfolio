# Progress

One line per session: what was done, and the single next concrete action.

- **2026-12-08** · Phase 0 drafted: README (purpose, non-goals, home-screen question, cadences, requirements, gates,
  definition of done) and DECISIONS D-001 to D-012. **Next:** Sumon rewrites the two README paragraphs, makes the
  requirement cuts and answers the open questions in DECISIONS.md; then create the `isa-platform` repository and move
  this folder there before step 8.
- **2026-12-08** · Phase 1 built (steps 8 to 19): npm workspace with strict TypeScript and branded units, Zod env,
  ESLint, CI; schema migration 0001 with the corrections in D-014; Python collector (Trading 212, Frankfurter FX,
  trading calendars, run log, raw payloads), backfill and labelled sample seed; formula engine with known-answer and
  property tests (found a floating-point bug in the tail size); compute job; all six API endpoints with the session
  cookie. 94 TypeScript and 32 Python tests pass against Postgres 16. **Next:** Sumon creates the `isa-platform`
  repository and supplies a database, a read-only Trading 212 key and a price provider; then run collect by hand,
  check every field against the raw payload, and start the week for Gate 1.
- **2026-12-08** · Phase 2 built (steps 21 to 27): design brief drafted; tokens validated for contrast and
  colour blindness, which found and fixed 15 failures in the guide's palette (D-021); self-hosted type; page shell,
  grid and fixed-height cards; component library in Storybook with four states each; axe on all 31 stories in both
  themes with no violations and no layout shift; animated hero figure and disclosure gated on reduced motion.
  **Next:** Phase 3 (shell, routing, the seven screens) against the sample data, while waiting on Gate 1's
  credentials; and Sumon redoes the reference analysis for the brief.
- **2026-12-08** · Phase 3 built (steps 28 to 33): router, query keys, per-card error boundaries, stale banner,
  sign-in; all seven screens plus Settings; the watchlist endpoint and the write endpoints (journal, reconsider,
  review, policy, watchlist) with migration 0002; trading-day ranges; filters, sort and cross-filtering in the
  URL; forms that validate on blur and save explicitly. Live checks: axe clean on every screen, URL state survives
  a fresh browser, a broken endpoint degrades card by card. 197 TypeScript and 35 Python tests pass.
  **Next:** Gate 2 (a stranger and a stopwatch), then Phase 4 (charts) while waiting on Gate 1's credentials.
- **2026-12-08** · Phase 4 built (steps 35 to 42), with Gate 2 still not run: chart primitives on visx; price,
  drawdown, indexed comparison and brush zoom; drift and weight-against-risk bars; clustered correlation heatmap;
  return distribution; exposure by domicile; all wired into the screens with crosshair, keyboard, URL state and
  cross-filtering. Found and fixed: hidden tab stops in closed panels, a brush reset on quick drags, a 2,500-row
  hidden table rebuilt on every click. 5ms filter change, 150 KB initial JavaScript, budget enforced in CI. 209
  TypeScript and 35 Python tests pass. **Next:** Gate 2, then Phase 5 (tests, security, deployment); Gate 1 still
  waits on the repository, database, Trading 212 key and price provider.
- **2026-12-08** · Phase 5 built (steps 43 to 48), Gate 2 still not run: edge-case and visual tests and the one
  end-to-end test; an accessibility audit as tests; sign-in throttling, scrubbed error tracking, dependency audits,
  monthly integrity checks, tested backups and demo mode; a prebuilt Vercel deployment with branch-database
  previews; health endpoint, notifications, retry and watchdog; the Gate 3 report. Found and fixed five real bugs
  (D-028), including API functions that could never have loaded on Vercel. 246 TypeScript, 40 Python and 43
  end-to-end checks pass. **Next:** the accounts in docs/DEPLOY.md and the one-off checks there; Gate 2; then
  Gate 1 and the month for Gate 3.
- **2026-12-08** · Phase 6 built where code can go (steps 49 and 50): the installable app (manifest, service
  worker, offline banner, saved data cleared on sign-out); a scaling review with `npm run bench:scale` and five
  fixes found at 50 holdings; the six criteria as a checklist in the README (two ticked). The publication is held
  until the three articles in docs/PUBLICATION.md exist. Found and fixed: sign-out never left the screen, and the
  browser cache served the portfolio for a minute after it. Moved to its own repository, `isa-portfolio`.
  **Next:** write the three articles; Gate 2; then the accounts in docs/DEPLOY.md, `ISA_LIVE=true`, Gate 1 and
  the month for Gate 3.
