// npm run compute: rebuild the derived tables. Runs after every collection in .github/workflows/collect.yml.
import { execFileSync } from 'node:child_process';
import { createSql } from '@isa/db';
import { computeEnvSchema, parseEnv } from '@isa/domain';
import { computeAll } from './compute';
import { withRunLog } from './runlog';

const env = parseEnv(computeEnvSchema, process.env);
// Every derived row names the code that computed it, so a formula fix can find the rows it affects.
const codeVersion = (env.CODE_VERSION ?? gitSha() ?? 'local').slice(0, 12);
const sql = createSql(env.DATABASE_URL, { max: 2 });
try {
  let summary;
  await withRunLog(sql, 'compute', codeVersion, async () => {
    summary = await computeAll(sql, { codeVersion });
    return { rowsWritten: summary.rowsWritten, detail: { ...summary } };
  });
  console.log('compute:', summary);
} catch (e) {
  console.error('compute failed:', e instanceof Error ? e.message : e);
  process.exitCode = 1;
} finally {
  await sql.end();
}

function gitSha(): string | null {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}
