# Deploying and running it unattended

Phase 5 (guide chapters 30 to 32). Everything here is built and tested; what remains needs your accounts. Nothing
in this file asks you to paste a secret anywhere but the provider's own settings page.

## Before the first deploy

1. **The repository is `isa-portfolio`** (D-012). Its scheduled workflows (Collect, Watchdog, Backup, Integrity,
   Deploy) wait for the repository variable `ISA_LIVE`: set it to `true` (Settings, Secrets and variables,
   Actions, Variables) once the secrets below are in place, and they start.
2. **Database: Neon** (D-028). Branching gives every pull request its own copy of the data. Create a project, note
   its id, and confirm the backup retention period in its settings rather than assuming it.
3. **Vercel**: import the repository, set the Root Directory to `apps/web`. `vercel.json` there tells Vercel to
   install from the repository root and run `npm run build:vercel`. In the project's environment variables, for
   Preview and Production: `APP_PASSWORD`, `SESSION_SECRET`; for Production only: `DATABASE_URL`.
4. **GitHub secrets** (Settings, Secrets and variables, Actions):

   | Secret                                               | Used by                                      |
   | ---------------------------------------------------- | -------------------------------------------- |
   | `DATABASE_URL`                                       | Collect, Watchdog, Backup, Integrity, Deploy |
   | `T212_API_KEY`, `T212_API_SECRET` (read-only)        | Collect                                      |
   | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`             | Collect, Watchdog, Integrity                 |
   | `BACKUP_PASSPHRASE`                                  | Backup                                       |
   | `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Deploy                                       |
   | `NEON_API_KEY`                                       | Deploy (branch databases)                    |
   | `SENTRY_DSN` (optional)                              | Collect                                      |

   Variables (not secrets): `NEON_PROJECT_ID`, `PRICE_PROVIDER`, and optionally `VITE_SENTRY_DSN`.

5. **Broker key**: generate it with account, portfolio and history permissions only. A read-scoped key that leaks
   exposes your holdings; a trading-scoped one exposes your capital (guide chapter 30).
6. **Uptime monitor**: point a free monitor (UptimeRobot, Better Stack) at `https://<your-domain>/api/health`
   every 15 minutes, alerting on any non-200. It covers the one failure nothing inside can report: GitHub Actions
   not running at all.

## The deploy checklist

| #   | Check                                    | How                                                                                       |
| --- | ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| 1   | CI green: lint, typecheck, tests, build  | Production deploys only after CI passes on `main` (`workflow_run`)                        |
| 2   | The preview opens with real data         | Every pull request: a Neon branch, a preview, `scripts/smoke.mjs`                         |
| 3   | Migrations applied and reversible        | Applied by the pipeline before the build; every migration has a `.down.sql`, tested in CI |
| 4   | No new secret that is not configured     | Env schemas fail at startup; the smoke check sees `/api/health` "down"                    |
| 5   | Bundle within budget                     | `npm run check:bundle` in CI and in the deploy job                                        |
| 6   | Visual diffs reviewed, not auto-accepted | You. CI uploads (and prints) the screenshots when they differ                             |

Visual baselines come from CI's browser build, not a laptop's: fonts rasterise differently between Chromium
builds. To update one, review the `visual-diffs` artifact of the failing run, then copy each `-actual.png` you
accept over its baseline in `tests/visual/__screenshots__`.

## Rollback

Vercel keeps every deployment: Deployments, the previous one, Promote to Production. Or
`npx vercel rollback --token <token>`. The database needs nothing: migrations only ever add (expand, migrate,
contract), so the previous application always runs against the current schema. A column is dropped only in a
later deploy, once nothing reads it.

## Checks you run once

- **The revoked-key test** (step 47's "done when"). Revoke the Trading 212 key. The next scheduled collection
  fails, retries ten minutes later and fails again: a Telegram message arrives within the hour, `/api/health`
  turns 503, and every screen says "Collection is failing". Then issue a new key and update the secret.
- **A restore** (step 45's "done when"). The Backup workflow restores every dump into a throwaway Postgres and
  queries it before keeping it. To do it by hand: `gpg --decrypt isa-….dump.gpg > isa.dump`, then
  `npm run db:restore-check -- isa.dump`.
- **A trivial migration in a pull request** (step 46's "done when"): add `db/migrations/0004_example.sql` with
  `comment on table prices is 'example';` and its `.down.sql`, open a pull request, and watch the preview come up
  on its own branch database with the new schema. Close it without merging.
- **The history scan**, before making the repository public and quarterly: `npm run audit:history`.

## Demo mode

`npm run demo` builds a separate database from the labelled sample seed and starts the app on it. Every screen
says "Sample data". Use it for screenshots; nothing real is ever in it.

## Gate 3

Leave everything untouched for a month, then run `npm run gate3` against production. It checks every scheduled
collection slot against the run log and the snapshots, measures the longest time the data was behind schedule,
and passes only when every weekday has data and it was never twelve hours behind.
