// npm run setup:env [-- <password>]: creates isa-platform/.env for local development.
// Uses the local Postgres defaults from the README, a random 64-character session secret, and the password you
// give (or local-dev-password). Refuses to overwrite an existing .env. The file is ignored by git.
import { randomBytes } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(path)) {
  console.log(`${path} already exists; leaving it unchanged. Edit it by hand, or delete it and run this again.`);
  process.exit(0);
}
const password = process.argv[2] ?? 'local-dev-password';
if (password.length < 12) {
  console.error('The password must be at least 12 characters.');
  process.exit(1);
}
writeFileSync(
  path,
  [
    '# Local development only. Never committed (see .gitignore).',
    'DATABASE_URL=postgres://postgres:postgres@localhost:5432/isa',
    `APP_PASSWORD=${password}`,
    `SESSION_SECRET=${randomBytes(32).toString('hex')}`,
    '',
  ].join('\n'),
);
console.log(`Created ${path}`);
console.log(`Sign in with: ${password}`);
console.log('Next: npm run doctor');
