// npm run doctor: checks everything the app needs, in order, and says how to fix the first problem.
//   1. Node version   2. isa-platform/.env   3. each variable   4. the database   5. the schema   6. data
// Never prints a secret's value.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createSql, loadMigrations } from '@isa/db';
import { apiEnvSchema, EnvError, parseEnv } from '@isa/domain';

const root = fileURLToPath(new URL('..', import.meta.url));
let failed = false;
const ok = (msg: string) => console.log(`  ✓ ${msg}`);
const bad = (msg: string, fix: string) => {
  failed = true;
  console.log(`  ✗ ${msg}\n      → ${fix}`);
};

console.log('ISA platform: checking your setup\n');

// The strictest engine among the dependencies (react-router, jsdom): 22.22.2+, 24.15+ or 26+.
const [major = 0, minor = 0, patch = 0] = process.versions.node.split('.').map(Number);
const nodeOk =
  major >= 26 ||
  (major === 24 && minor >= 15) ||
  major === 25 ||
  (major === 22 && (minor > 22 || (minor === 22 && patch >= 2)));
if (nodeOk) ok(`Node ${process.versions.node}`);
else
  bad(
    `Node ${process.versions.node} is too old (needs 22.22.2+, or 24.15+)`,
    'Upgrade Node. With nvm: nvm install 24 && nvm use 24   (or download the LTS from https://nodejs.org)',
  );

const envPath = `${root}.env`;
if (existsSync(envPath)) ok(`Found ${envPath}`);
else
  bad(
    `No .env file at ${envPath}`,
    'Copy .env.example to .env in the isa-platform folder (next to package.json) and fill it in',
  );

let databaseUrl: string | undefined;
try {
  const env = parseEnv(apiEnvSchema, process.env);
  databaseUrl = env.DATABASE_URL;
  ok('DATABASE_URL, APP_PASSWORD and SESSION_SECRET are set and valid');
} catch (e) {
  if (!(e instanceof EnvError)) throw e;
  for (const line of e.message.split('\n').slice(1)) {
    const [name, problem] = line.trim().split(/:\s(.+)/);
    const fix =
      name === 'APP_PASSWORD'
        ? 'Add APP_PASSWORD=<at least 12 characters> to .env; it is the password you sign in with'
        : name === 'SESSION_SECRET'
          ? 'Add SESSION_SECRET=<at least 32 random characters> to .env'
          : 'Add DATABASE_URL=postgres://postgres:postgres@localhost:5432/isa to .env';
    bad(`${name} ${problem}`, fix);
  }
  databaseUrl = process.env.DATABASE_URL?.startsWith('postgres') ? process.env.DATABASE_URL : undefined;
}

if (databaseUrl) {
  const sql = createSql(databaseUrl, { max: 1 });
  try {
    await sql`select 1`;
    const host = new URL(databaseUrl);
    ok(`Connected to Postgres at ${host.hostname}:${host.port || 5432}${host.pathname}`);
    const [{ exists } = { exists: false }] = await sql<
      { exists: boolean }[]
    >`select to_regclass('public.schema_migrations') is not null as exists`;
    const applied = exists
      ? (await sql<{ version: string }[]>`select version from schema_migrations`).map((r) => r.version)
      : [];
    const pending = loadMigrations().filter((m) => !applied.includes(m.version));
    if (pending.length === 0) ok(`Schema is up to date (${applied.length} migrations)`);
    else
      bad(
        `${pending.length} migration${pending.length === 1 ? '' : 's'} not applied (${pending.map((m) => m.name).join(', ')})`,
        'Run: npm run db:migrate',
      );
    if (pending.length === 0) {
      const [counts] = await sql<{ snapshots: number; metrics: number }[]>`
        select (select count(*) from position_snapshots)::int as snapshots, (select count(*) from metrics_daily)::int as metrics`;
      if (!counts?.snapshots)
        bad(
          'No positions collected yet',
          'For sample data, run: cd apps/collector && .venv/bin/python -m collector.sample_seed  (Windows: .venv\\Scripts\\python)',
        );
      else ok(`${counts.snapshots} position snapshots`);
      if (counts?.snapshots && !counts.metrics) bad('Nothing computed yet', 'Run: npm run compute');
      else if (counts?.metrics) ok(`${counts.metrics} computed metric rows`);
    }
  } catch (e) {
    const err = e as { code?: string; message?: string };
    const host = new URL(databaseUrl);
    if (err.code === 'ECONNREFUSED' || err.code === 'ENOTFOUND' || err.code === 'CONNECT_TIMEOUT')
      bad(
        `Cannot reach Postgres at ${host.hostname}:${host.port || 5432}`,
        'Start Postgres. With Docker: docker run --name isa-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16  (or docker start isa-db)',
      );
    else if (err.code === '3D000')
      bad(
        `The database ${host.pathname.slice(1)} does not exist`,
        `Create it. With Docker: docker exec isa-db createdb -U postgres ${host.pathname.slice(1)}`,
      );
    else if (err.code === '28P01')
      bad('Postgres rejected the user name or password in DATABASE_URL', 'Check the user and password in DATABASE_URL');
    else
      bad(`Postgres error: ${err.message ?? String(e)}`, 'Check DATABASE_URL and that Postgres 15 or newer is running');
  } finally {
    await sql.end({ timeout: 1 });
  }
}

console.log(
  failed
    ? '\nFix the first ✗ above, then run npm run doctor again.'
    : '\nAll good. Start the app with: npm run dev  (then open http://localhost:5173)',
);
process.exit(failed ? 1 : 0);
