// Runs before `npm run doctor` and `npm run dev` with no dependencies of its own, so it works even when
// node_modules is missing or half-installed, and says what to do instead of printing a stack trace.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const problems = [];

// The strictest engine among the dependencies (react-router, jsdom): 22.22.2+, 24.15+ or 26+.
const [major, minor, patch] = process.versions.node.split('.').map(Number);
const nodeOk =
  major >= 25 || (major === 24 && minor >= 15) || (major === 22 && (minor > 22 || (minor === 22 && patch >= 2)));
if (!nodeOk) {
  problems.push(
    `Node ${process.versions.node} is too old (needs 22.22.2+, or 24.15+). With nvm: nvm install 24 && nvm use 24`,
  );
}

// Each tool the scripts need: its package must be installed and its entry file present.
for (const pkg of ['tsx', 'vite', 'react', 'postgres']) {
  const dir = join(root, 'node_modules', pkg);
  const manifest = join(dir, 'package.json');
  if (!existsSync(manifest)) {
    problems.push(`The package "${pkg}" is not installed.`);
    continue;
  }
  const { main, bin } = JSON.parse(readFileSync(manifest, 'utf8'));
  const entry = typeof bin === 'string' ? bin : bin ? Object.values(bin)[0] : main;
  if (entry && !existsSync(join(dir, entry))) problems.push(`The package "${pkg}" is only partly installed.`);
}

if (problems.length) {
  console.error('Cannot start yet:\n');
  for (const p of problems) console.error(`  ✗ ${p}`);
  if (problems.some((p) => p.includes('package'))) {
    console.error(`\n  → Reinstall the dependencies, in ${root}:\n      rm -rf node_modules && npm install`);
    console.error('    If npm install shows an error, that error is the thing to fix (or paste it to Claude).');
  }
  process.exit(1);
}
