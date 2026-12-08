import { createHash } from 'node:crypto';
import type { Sql } from '@isa/db';

/**
 * Slows password guessing on the public deployment (guide chapter 30). A fixed delay alone does nothing against
 * parallel requests to serverless functions, so failures are counted per client in the database: ten wrong
 * passwords in fifteen minutes and that client waits. The owner's existing session cookie is unaffected.
 */
export const MAX_FAILURES = 10;
export const WINDOW_MINUTES = 15;

/** The caller's address as the platform reports it (Vercel sets x-real-ip), stored only as a short hash. */
export function clientKey(request: Request): string {
  const ip =
    request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  return createHash('sha256').update(ip).digest('hex').slice(0, 16);
}

/** Wrong passwords from this client inside the window, or null when the database cannot say. */
export async function recentFailures(sql: Sql, client: string, now: Date): Promise<number | null> {
  try {
    const since = new Date(now.getTime() - WINDOW_MINUTES * 60_000);
    const [row] = await sql<{ n: number }[]>`
      select count(*)::int as n from sign_in_attempts where client = ${client} and not ok and at > ${since}`;
    return row?.n ?? 0;
  } catch {
    // An unreachable database must not lock the owner out of seeing that it is unreachable.
    return null;
  }
}

export async function recordAttempt(sql: Sql, client: string, ok: boolean, now: Date): Promise<void> {
  try {
    await sql`insert into sign_in_attempts (at, client, ok) values (${now}, ${client}, ${ok})`;
    if (ok) await sql`delete from sign_in_attempts where at < ${new Date(now.getTime() - 30 * 86_400_000)}`;
  } catch {
    // Best effort: the fixed delay still applies.
  }
}
