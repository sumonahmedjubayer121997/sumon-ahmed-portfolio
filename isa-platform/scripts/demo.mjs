// Demo mode (guide chapter 30, "secrets in a screenshot"): the app running on synthetic data only, behind one
// command, so sharing a screenshot is never sharing your net worth.
//
//   npm run demo              build the demo database if it is missing, then start the app on it
//   npm run demo -- --fresh   rebuild it first (new dates, new random walks)
//
// The demo database is DEMO_DATABASE_URL, or a database called isa_demo beside DATABASE_URL's. It holds only the
// labelled sample seed (every instrument named "(synthetic)", every row source = 'sample'), the seed refuses to
// run on a database holding real data, and every screen shows a "Sample data" label.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import postgres from 'postgres';

const env = { ...readDotenv(), ...process.env };
const base = env.DEMO_DATABASE_URL ?? env.DATABASE_URL;
if (!base) fail('Set DATABASE_URL (or DEMO_DATABASE_URL) in .env first; npm run setup:env creates it.');
const demoUrl = env.DEMO_DATABASE_URL ?? withDatabase(base, 'isa_demo');
const name = new URL(demoUrl).pathname.slice(1);
const fresh = process.argv.includes('--fresh');

const admin = postgres(withDatabase(demoUrl, 'postgres'), { max: 1, onnotice: () => {} });
let exists;
try {
  exists = (await admin`select 1 from pg_database where datname = ${name}`).length > 0;
  if (fresh && exists) {
    await admin.unsafe(`drop database ${name} with (force)`);
    exists = false;
  }
  if (!exists) await admin.unsafe(`create database ${name}`);
} catch (e) {
  fail(`Could not prepare the demo database ${name}: ${e.message}. Set DEMO_DATABASE_URL to one you can create.`);
} finally {
  await admin.end();
}

const childEnv = { ...process.env, DATABASE_URL: demoUrl };
if (!exists) {
  console.log(`Building the demo database ${name} from the sample seed…`);
  step('npm', ['run', 'db:migrate']);
  const venv =
    process.platform === 'win32' ? 'apps/collector/.venv/Scripts/python.exe' : 'apps/collector/.venv/bin/python';
  const python = existsSync(venv) ? venv.replace('apps/collector/', '') : 'python';
  step(python, ['-m', 'collector.sample_seed'], 'apps/collector');
  step('npm', ['run', 'compute']);
}
console.log(`Starting the app on ${name}. Every figure is synthetic.`);
spawn('npm', ['run', 'dev', '--', ...process.argv.slice(2).filter((a) => a !== '--fresh')], {
  env: childEnv,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

function step(cmd, args, cwd = '.') {
  const r = spawnSync(cmd, args, { env: childEnv, stdio: 'inherit', cwd, shell: process.platform === 'win32' });
  if (r.status !== 0) fail(`${cmd} ${args.join(' ')} failed.`);
}

function withDatabase(url, db) {
  const u = new URL(url);
  u.pathname = `/${db}`;
  return u.toString();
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
