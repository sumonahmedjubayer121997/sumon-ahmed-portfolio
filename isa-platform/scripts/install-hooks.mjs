// Installs a pre-commit hook that runs lint and the unit tests. Only when this folder is the repository root:
// while isa-platform lives inside another repository, a hook would run on that repository's commits too.
import { execFileSync } from 'node:child_process';
import { chmodSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(fileURLToPath(new URL('..', import.meta.url)));
const top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: here, encoding: 'utf8' }).trim();
if (resolve(top) !== here) {
  console.log(
    `Skipped: ${here} is inside the repository at ${top}. Install hooks once isa-platform has its own repository.`,
  );
  process.exit(0);
}
const hook = join(top, '.git', 'hooks', 'pre-commit');
writeFileSync(hook, '#!/bin/sh\nset -e\nnpm run lint\nnpm test\n');
chmodSync(hook, 0o755);
console.log(`Installed ${hook}`);
