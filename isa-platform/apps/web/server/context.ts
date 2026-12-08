import { createSql, type Sql } from '@isa/db';
import { apiEnvSchema, parseEnv, type ApiEnv } from '@isa/domain';

/** Everything a handler needs, injected so tests can supply their own database and clock. */
export interface Context {
  sql: Sql;
  env: Pick<ApiEnv, 'APP_PASSWORD' | 'SESSION_SECRET'>;
  now: () => Date;
  buildVersion: string;
}

let cached: Context | null = null;

/** The production context: environment parsed once per function instance, one small connection pool. */
export function defaultContext(): Context {
  if (cached) return cached;
  const env = parseEnv(apiEnvSchema, process.env);
  cached = {
    sql: createSql(env.DATABASE_URL, { max: 1 }),
    env,
    now: () => new Date(),
    buildVersion: (env.CODE_VERSION ?? process.env.VERCEL_GIT_COMMIT_SHA ?? 'local').slice(0, 12),
  };
  return cached;
}
