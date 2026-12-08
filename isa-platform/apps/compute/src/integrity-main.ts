// npm run integrity: the monthly integrity check (scheduled in .github/workflows/integrity.yml).
// Prints one line per check. With --alert, any warning or failure becomes an alert, which the notifier sends.
// Exits 1 when a check fails, so the scheduled job turns red as well.
import { createSql } from '@isa/db';
import { computeEnvSchema, parseEnv } from '@isa/domain';
import { formatReport, runIntegrityChecks } from './integrity';

const env = parseEnv(computeEnvSchema, process.env);
const sql = createSql(env.DATABASE_URL, { max: 1 });
try {
  const results = await runIntegrityChecks(sql, new Date());
  console.log(formatReport(results));
  const problems = results.filter((r) => r.status !== 'ok');
  if (process.argv.includes('--alert')) {
    for (const p of problems) {
      // Once per problem until someone acknowledges it, as for policy breaches.
      const key = `integrity:${p.check}`;
      const [open] = await sql`select 1 from alerts where breach_key = ${key} and acknowledged_at is null limit 1`;
      if (!open) {
        await sql`
          insert into alerts (rule, breach_key, severity, message)
          values ('integrity', ${key}, ${p.status === 'fail' ? 'critical' : 'warn'}, ${`Integrity check ${p.check}: ${p.detail}`})`;
      }
    }
  }
  if (results.some((r) => r.status === 'fail')) process.exitCode = 1;
} finally {
  await sql.end();
}
