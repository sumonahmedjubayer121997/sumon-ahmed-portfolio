import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Sql } from './client';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../../../db/migrations/', import.meta.url));

export interface Migration {
  version: string;
  name: string;
  sql: string;
  downSql: string | null;
  checksum: string;
}

/** Reads NNNN_name.sql files (and their NNNN_name.down.sql rollbacks) in version order. */
export function loadMigrations(dir = MIGRATIONS_DIR): Migration[] {
  return readdirSync(dir)
    .filter((f) => /^\d{4}_[a-z0-9_]+\.sql$/.test(f))
    .sort()
    .map((file) => {
      const sql = readFileSync(join(dir, file), 'utf8');
      const downPath = join(dir, file.replace(/\.sql$/, '.down.sql'));
      return {
        version: file.slice(0, 4),
        name: file.replace(/\.sql$/, ''),
        sql,
        downSql: existsSync(downPath) ? readFileSync(downPath, 'utf8') : null,
        checksum: createHash('sha256').update(sql).digest('hex'),
      };
    });
}

const LOCK_ID = 7_470_212; // arbitrary, constant: one migration run at a time

async function ensureTable(sql: Sql): Promise<void> {
  await sql`
    create table if not exists schema_migrations (
      version     text primary key,
      name        text not null,
      checksum    text not null,
      applied_at  timestamptz not null default now()
    )`;
}

/**
 * Applies every pending migration, each in its own transaction, under an advisory lock so two pipeline runs
 * cannot race. Refuses to run if an already-applied migration file has been edited: a schema change is a new
 * numbered file, never an edit of history.
 */
export async function migrateUp(sql: Sql, migrations = loadMigrations()): Promise<string[]> {
  await ensureTable(sql);
  const applied: string[] = [];
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${LOCK_ID})`;
    const done = new Map(
      (await tx<{ version: string; checksum: string }[]>`select version, checksum from schema_migrations`).map((r) => [
        r.version,
        r.checksum,
      ]),
    );
    for (const m of migrations) {
      const prior = done.get(m.version);
      if (prior !== undefined) {
        if (prior !== m.checksum)
          throw new Error(`${m.name} was edited after it was applied. Write a new migration instead.`);
        continue;
      }
      await tx.unsafe(m.sql);
      await tx`insert into schema_migrations (version, name, checksum) values (${m.version}, ${m.name}, ${m.checksum})`;
      applied.push(m.name);
    }
  });
  return applied;
}

/** Rolls back the latest applied migration, if it has a rollback file. */
export async function migrateDown(sql: Sql, migrations = loadMigrations()): Promise<string | null> {
  await ensureTable(sql);
  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${LOCK_ID})`;
    const [latest] = await tx<
      { version: string }[]
    >`select version from schema_migrations order by version desc limit 1`;
    if (!latest) return null;
    const m = migrations.find((x) => x.version === latest.version);
    if (!m) throw new Error(`Migration ${latest.version} is applied but its file is missing.`);
    if (!m.downSql) throw new Error(`${m.name} has no rollback file; it is marked as irreversible.`);
    await tx.unsafe(m.downSql);
    await tx`delete from schema_migrations where version = ${m.version}`;
    return m.name;
  });
}
