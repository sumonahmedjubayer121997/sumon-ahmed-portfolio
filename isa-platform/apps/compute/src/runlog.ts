import type { Sql } from '@isa/db';

export interface RunResult {
  rowsWritten: number;
  detail?: Record<string, unknown>;
}

/**
 * The TypeScript side of the run log (the collector has the Python side): a row at the start with status
 * 'running', updated at the end. A crash leaves 'running' forever, which is itself the signal.
 */
export async function withRunLog(
  sql: Sql,
  kind: string,
  codeVersion: string,
  fn: () => Promise<RunResult>,
): Promise<RunResult> {
  const [row] = await sql<{ id: string }[]>`
    insert into ingest_runs (kind, status, code_version) values (${kind}, 'running', ${codeVersion}) returning id`;
  const id = row!.id;
  try {
    const result = await fn();
    await sql`
      update ingest_runs set finished_at = now(), status = 'ok', rows_written = ${result.rowsWritten},
        detail = ${sql.json(result.detail ?? {})} where id = ${id}`;
    return result;
  } catch (e) {
    const message = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    await sql`update ingest_runs set finished_at = now(), status = 'failed', error = ${message.slice(0, 2000)} where id = ${id}`;
    throw e;
  }
}
