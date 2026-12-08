import postgres from 'postgres';

export type Sql = postgres.Sql;

/**
 * One small pool per process. Serverless functions and scheduled jobs each hold at most a couple of
 * connections; `prepare: false` keeps it compatible with transaction-mode poolers (Supabase, Neon).
 */
export function createSql(databaseUrl: string, options: { max?: number } = {}): Sql {
  return postgres(databaseUrl, {
    max: options.max ?? 2,
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
  });
}
