// npm run db:migrate            apply pending migrations
// npm run db:migrate -- --down  roll back the latest one
import { computeEnvSchema, parseEnv } from '@isa/domain';
import { createSql } from './client';
import { migrateDown, migrateUp } from './migrations';

const env = parseEnv(computeEnvSchema, process.env);
const sql = createSql(env.DATABASE_URL, { max: 1 });
try {
  if (process.argv.includes('--down')) {
    const name = await migrateDown(sql);
    console.log(name ? `Rolled back ${name}` : 'Nothing to roll back');
  } else {
    const applied = await migrateUp(sql);
    console.log(applied.length ? `Applied ${applied.join(', ')}` : 'Schema is up to date');
  }
} finally {
  await sql.end();
}
