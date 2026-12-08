import { randomBytes } from 'node:crypto';
import { createSql, type Sql } from './client';
import { migrateUp } from './migrations';

/**
 * Database tests run against a real Postgres (the schema's constraints are the thing under test).
 * TEST_DATABASE_URL points at a server where the user may create databases; each test file gets a fresh,
 * migrated database that is dropped afterwards. In CI REQUIRE_DB_TESTS=1 turns a missing database into a
 * failure instead of a skip, so the suite can never pass by quietly running nothing.
 */
export const testDatabaseUrl = process.env.TEST_DATABASE_URL;

if (!testDatabaseUrl && process.env.REQUIRE_DB_TESTS === '1') {
  throw new Error('REQUIRE_DB_TESTS=1 but TEST_DATABASE_URL is not set');
}

export const hasTestDatabase = Boolean(testDatabaseUrl);

export interface TestDatabase {
  sql: Sql;
  url: string;
  drop: () => Promise<void>;
}

export async function createTestDatabase(options: { migrate?: boolean } = {}): Promise<TestDatabase> {
  if (!testDatabaseUrl) throw new Error('TEST_DATABASE_URL is not set');
  const name = `isa_test_${randomBytes(6).toString('hex')}`;
  const admin = createSql(testDatabaseUrl, { max: 1 });
  await admin.unsafe(`create database ${name}`);
  const url = new URL(testDatabaseUrl);
  url.pathname = `/${name}`;
  const sql = createSql(url.toString(), { max: 4 });
  if (options.migrate !== false) await migrateUp(sql);
  return {
    sql,
    url: url.toString(),
    drop: async () => {
      await sql.end();
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}
