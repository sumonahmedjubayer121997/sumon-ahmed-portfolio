// npm run gate3 [-- --days 30]: the Gate 3 report, from the data alone. Exits 1 when the gate is not passed.
import { createSql } from '@isa/db';
import { computeEnvSchema, parseEnv } from '@isa/domain';
import { formatGate3, gate3Report } from './gate3';

const env = parseEnv(computeEnvSchema, process.env);
const i = process.argv.indexOf('--days');
const days = i > 0 ? Number(process.argv[i + 1]) : 30;
const sql = createSql(env.DATABASE_URL, { max: 1 });
try {
  const report = await gate3Report(sql, new Date(), days);
  console.log(formatGate3(report));
  if (!report.passed) process.exitCode = 1;
} finally {
  await sql.end();
}
