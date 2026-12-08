// Backups, and proof that they restore (guide chapter 30: "an untested backup is a belief, not a backup").
//
//   npm run db:backup                      dump DATABASE_URL to backups/isa-<timestamp>.dump (pg_dump, custom format)
//   npm run db:restore-check -- <file>     restore a dump into a scratch database, query it, then drop it
//
// The scratch database is SCRATCH_DATABASE_URL if set (CI points it at a throwaway Postgres), otherwise a new
// database created beside DATABASE_URL's and dropped afterwards. Needs pg_dump and pg_restore on the PATH, at the
// server's major version or newer. Credentials are passed in the environment, never on the command line.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import postgres from 'postgres';

const [command, fileArg] = process.argv.slice(2);
const env = { ...readDotenv(), ...process.env };
const databaseUrl = env.DATABASE_URL;
if (!databaseUrl && !(command === 'restore-check' && env.SCRATCH_DATABASE_URL)) {
  fail('DATABASE_URL is not set (in the environment or .env).');
}

if (command === 'backup') backup();
else if (command === 'restore-check') await restoreCheck(fileArg);
else fail('Usage: node scripts/backup.mjs backup | restore-check <file>');

function backup() {
  mkdirSync('backups', { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const file = join('backups', `isa-${stamp}.dump`);
  run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', '--file', file], databaseUrl);
  console.log(`Backup written: ${file} (${(statSync(file).size / 1024).toFixed(0)} KB)`);
}

async function restoreCheck(file) {
  if (!file || !existsSync(file)) fail(`No dump at ${file ?? '(none given)'}. Run npm run db:backup first.`);
  let scratchUrl = env.SCRATCH_DATABASE_URL;
  let admin = null;
  let name = null;
  if (!scratchUrl) {
    name = `isa_restore_check_${Date.now()}`;
    admin = postgres(databaseUrl, { max: 1, onnotice: () => {} });
    await admin.unsafe(`create database ${name}`);
    const u = new URL(databaseUrl);
    u.pathname = `/${name}`;
    scratchUrl = u.toString();
  }
  try {
    run('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', file], scratchUrl, '--dbname');
    const sql = postgres(scratchUrl, { max: 1, onnotice: () => {} });
    try {
      const [row] = await sql`
        select (select count(*) from position_snapshots)::int as snapshots,
               (select max(captured_at) from position_snapshots) as latest,
               (select count(*) from prices)::int as prices,
               (select count(*) from schema_migrations)::int as migrations`;
      console.log(
        `Restored ${file} into a scratch database and queried it: ${row.snapshots} snapshots (latest ` +
          `${row.latest ? row.latest.toISOString() : 'none'}), ${row.prices} prices, ${row.migrations} migrations applied.`,
      );
      if (row.migrations === 0) fail('The restored database has no migrations recorded; the dump is incomplete.');
    } finally {
      await sql.end();
    }
  } finally {
    if (admin) {
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    }
  }
}

/** Runs a Postgres client tool with the connection given through the environment, not argv. */
function run(tool, args, url, dbFlag) {
  const u = new URL(url);
  const pgEnv = {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: u.pathname.slice(1),
    PGSSLMODE: u.searchParams.get('sslmode') ?? process.env.PGSSLMODE ?? 'prefer',
  };
  const full = dbFlag ? [...args, dbFlag, pgEnv.PGDATABASE] : args;
  const r = spawnSync(tool, full, { env: pgEnv, stdio: ['ignore', 'inherit', 'pipe'], encoding: 'utf8' });
  if (r.error) fail(`${tool} is not installed or not on the PATH (${r.error.message}).`);
  if (r.status !== 0) fail(`${tool} failed: ${(r.stderr || '').replaceAll(pgEnv.PGPASSWORD || '\0', '***').trim()}`);
}

function readDotenv() {
  if (!existsSync('.env')) return {};
  return Object.fromEntries(
    readFileSync('.env', 'utf8')
      .split('\n')
      .filter((l) => /^[A-Z_][A-Z0-9_]*=/.test(l))
      .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^["']|["']$/g, '')]),
  );
}

function fail(message) {
  console.error(message);
  process.exit(1);
}
