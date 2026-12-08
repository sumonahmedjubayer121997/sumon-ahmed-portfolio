// Searches every commit that touched this folder for anything shaped like a credential (guide chapter 30:
// "history is forever, even after a delete commit"). A hit means rotate the credential, not delete the line.
//   npm run audit:history
// Run it before the repository is made public, after moving it, and quarterly.
import { execFileSync } from 'node:child_process';

const PATTERNS = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/],
  ['Telegram bot token', /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['Sentry auth token', /\bsntrys_[A-Za-z0-9_=]{20,}\b/],
  // A database URL with a password, to anything but a local or throwaway server.
  [
    'database URL with a password',
    /postgres(?:ql)?:\/\/[^:\s/]+:[^@\s]{6,}@(?!localhost|127\.0\.0\.1|db\b|postgres\b)[a-z0-9.-]+\.[a-z]{2,}/i,
  ],
  [
    'secret-looking assignment',
    /\b(?:T212_API_(?:KEY|SECRET)|SESSION_SECRET|APP_PASSWORD|TELEGRAM_BOT_TOKEN|BACKUP_PASSPHRASE)\s*=\s*['"]?(?!\$|\{|<|your|change|example|x{6,}|\.\.\.)[^\s'"#]{12,}/,
  ],
];

const log = execFileSync(
  'git',
  ['log', '-p', '--all', '--no-color', '--format=commit %H %ad', '--date=short', '--', '.'],
  {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
  },
);
let commit = '';
let file = '';
let commits = 0;
const hits = [];
for (const line of log.split('\n')) {
  if (line.startsWith('commit ')) {
    commit = line.slice(7, 19);
    commits++;
  } else if (line.startsWith('+++ b/')) file = line.slice(6);
  else if (line.startsWith('+') && !line.startsWith('+++')) {
    for (const [name, re] of PATTERNS) {
      if (re.test(line)) hits.push(`${commit} ${file}: ${name}: ${line.slice(1, 120).trim()}`);
    }
  }
}
if (hits.length) {
  console.error(
    `Possible credentials in history (${hits.length}). Rotate each one that is real:\n  ${hits.join('\n  ')}`,
  );
  process.exit(1);
}
console.log(`No credential-shaped strings in ${commits} commits touching this folder.`);
