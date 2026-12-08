// Fails the lint when a secret could reach the browser or the repository (requirement N8).
//   1. Nothing under apps/web/src (the client bundle) may mention the broker credentials or server secrets,
//      and nothing anywhere in apps/web may mention the broker credentials.
//   2. No VITE_ variable (which Vite exposes to the client bundle) may look like a secret.
//   3. No .env file other than .env.example may be tracked by git.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const problems = [];

function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx|js|jsx|html|css)$/.test(name)) yield_(p);
  }
}

const clientOnlySecrets =
  /T212_|BROKER|DATABASE_URL|SESSION_SECRET|APP_PASSWORD|TELEGRAM_(BOT_)?TOKEN|BACKUP_PASSPHRASE/;
const secretLookingViteVar = /VITE_[A-Z0-9_]*(KEY|SECRET|TOKEN|PASSWORD|DATABASE)/;

function yield_(file) {
  const text = readFileSync(file, 'utf8');
  const rel = relative(root, file);
  if (clientOnlySecrets.test(text)) problems.push(`${rel}: client code mentions a server-only secret`);
  if (secretLookingViteVar.test(text)) problems.push(`${rel}: a VITE_ variable looks like a secret`);
}

walk(join(root, 'apps/web/src'));

// The API functions may read the database and session secrets, but never the broker credentials (requirement N9).
function walkBrokerOnly(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'node_modules' || name === 'dist') continue;
    if (statSync(p).isDirectory()) walkBrokerOnly(p);
    else if (/\.(ts|js)$/.test(name) && /T212_|BROKER_/.test(readFileSync(p, 'utf8'))) {
      problems.push(`${relative(root, p)}: the web app's server code mentions the broker credentials`);
    }
  }
}
for (const d of ['apps/web/api', 'apps/web/server']) walkBrokerOnly(join(root, d));

for (const f of ['.env.example']) {
  const text = readFileSync(join(root, f), 'utf8');
  if (secretLookingViteVar.test(text)) problems.push(`${f}: a VITE_ variable looks like a secret`);
}

try {
  const tracked = execFileSync('git', ['ls-files', '--', '.'], { cwd: root, encoding: 'utf8' }).split('\n');
  for (const f of tracked) {
    if (/(^|\/)\.env($|\.)/.test(f) && !f.endsWith('.env.example'))
      problems.push(`${f}: an .env file is tracked by git`);
  }
} catch {
  // Not a git checkout (e.g. a tarball); nothing to check.
}

if (problems.length) {
  console.error(`Secret check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('Secret check passed.');
