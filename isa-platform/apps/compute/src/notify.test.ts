import { FIXTURE_PORTFOLIO, loadFixturePolicy, loadFixturePortfolio } from '@isa/db/fixtures';
import { createTestDatabase, hasTestDatabase, type TestDatabase } from '@isa/db/testing';
import { notifyEnvSchema, parseEnv } from '@isa/domain';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { computeAll } from './compute';
import { evaluateOperationalAlerts, sendPendingAlerts, telegramSender } from './notify';

const FRESH = new Date('2026-12-07T18:00:00Z');

describe('telegramSender', () => {
  it('posts to the Bot API, and never puts the token in an error', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const ok = telegramSender('123456:secret-token-value-abcdefgh', '-1001', (url, init) => {
      calls.push({ url: url as string, body: JSON.parse(init!.body as string) });
      return Promise.resolve(new Response('{}', { status: 200 }));
    });
    await ok('ISA · test');
    expect(calls[0]!.url).toBe('https://api.telegram.org/bot123456:secret-token-value-abcdefgh/sendMessage');
    expect(calls[0]!.body).toMatchObject({ chat_id: '-1001', text: 'ISA · test' });
    const refused = telegramSender('123456:secret-token-value-abcdefgh', '-1001', () =>
      Promise.resolve(new Response('', { status: 401 })),
    );
    await expect(refused('x')).rejects.toThrow(/^Telegram refused the message \(401\)$/);
  });

  it('needs both Telegram settings or neither', () => {
    expect(() => parseEnv(notifyEnvSchema, { DATABASE_URL: 'postgres://x/y', TELEGRAM_CHAT_ID: '42' })).toThrow(
      /set both TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, or neither/,
    );
    expect(parseEnv(notifyEnvSchema, { DATABASE_URL: 'postgres://x/y' }).TELEGRAM_BOT_TOKEN).toBeUndefined();
  });
});

describe.skipIf(!hasTestDatabase)('notifications (real Postgres)', () => {
  let db: TestDatabase;
  const run = (status: 'ok' | 'failed', at: string) =>
    db.sql`insert into ingest_runs (kind, status, started_at, finished_at, error)
           values ('collect', ${status}, ${at}, ${at}, ${status === 'failed' ? 'UpstreamError: 401 unauthorised' : null})`;
  const open = async (rule: string) =>
    (await db.sql`select 1 from alerts where rule = ${rule} and acknowledged_at is null`).length;

  beforeAll(async () => {
    db = await createTestDatabase();
    const ids = await loadFixturePortfolio(db.sql, FIXTURE_PORTFOLIO, 300);
    // Targets far from the fixture's weights, so the compute job records breaches in the outbox.
    await loadFixturePolicy(db.sql, { [ids[0]!]: 0.4, [ids[1]!]: 0.3, [ids[2]!]: 0.3 });
    await computeAll(db.sql, { codeVersion: 'notify' });
    await run('ok', '2026-12-07T16:37:00Z');
  });
  afterAll(() => db?.drop());

  it('raises nothing while collection works and the data is current', async () => {
    expect(await evaluateOperationalAlerts(db.sql, FRESH)).toEqual([]);
  });

  it('one failed collection is not news; two in a row raise one alert, once; success resolves it', async () => {
    await run('failed', '2026-12-07T17:00:00Z');
    expect(await evaluateOperationalAlerts(db.sql, FRESH)).toEqual([]);
    await run('failed', '2026-12-07T17:10:00Z');
    expect(await evaluateOperationalAlerts(db.sql, FRESH)).toEqual(['collection_failing']);
    expect(await evaluateOperationalAlerts(db.sql, FRESH)).toEqual([]); // still failing: no repeat
    const [a] = await db.sql<{ message: string }[]>`select message from alerts where rule = 'collection_failing'`;
    expect(a!.message).toMatch(/^The last 2 collections failed \(UpstreamError: 401 unauthorised\)/);
    await run('ok', '2026-12-07T17:30:00Z');
    await evaluateOperationalAlerts(db.sql, FRESH);
    expect(await open('collection_failing')).toBe(0);
  });

  it('raises data_stale twelve hours past schedule, not over a weekend', async () => {
    // The fixture snapshot is Monday 16:37; the next run due is 19:37, so twelve hours late is 07:37 Tuesday.
    expect(await evaluateOperationalAlerts(db.sql, new Date('2026-12-08T07:00:00Z'))).toEqual([]);
    expect(await evaluateOperationalAlerts(db.sql, new Date('2026-12-08T07:40:00Z'))).toEqual(['data_stale']);
  });

  it('without a channel, keeps everything in the outbox', async () => {
    const r = await sendPendingAlerts(db.sql, null, FRESH);
    expect(r.sent).toBe(0);
    expect(r.pending).toBeGreaterThan(2); // breaches from compute, plus the two operational alerts
  });

  it('sends each alert once, oldest first, and caps a backlog at ten plus a count', async () => {
    for (let i = 0; i < 12; i++) {
      await db.sql`insert into alerts (rule, severity, message, fired_at) values ('integrity', 'warn', ${'check ' + i}, now())`;
    }
    const sent: string[] = [];
    const r = await sendPendingAlerts(
      db.sql,
      (t) => {
        sent.push(t);
        return Promise.resolve();
      },
      FRESH,
    );
    expect(sent).toHaveLength(11);
    expect(sent[0]).toMatch(/^ISA · (Policy breach|Collection is failing)\n/);
    expect(sent.at(-1)).toMatch(/^ISA · \d+ more alerts\nSee the dashboard/);
    expect(r.pending).toBe(0);
    const again: string[] = [];
    await sendPendingAlerts(
      db.sql,
      (t) => {
        again.push(t);
        return Promise.resolve();
      },
      FRESH,
    );
    expect(again).toEqual([]);
  });
});
