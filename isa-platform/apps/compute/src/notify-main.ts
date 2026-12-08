// npm run notify: raise the operational alerts, then send everything in the outbox. Runs at the end of every
// collection and hourly on its own (.github/workflows/watchdog.yml), so a collector that stops running entirely
// is noticed too. One JSON line per event, like the collector.
import { createSql } from '@isa/db';
import { notifyEnvSchema, parseEnv } from '@isa/domain';
import { evaluateOperationalAlerts, sendPendingAlerts, telegramSender } from './notify';

const log = (event: string, fields: Record<string, unknown> = {}) =>
  console.log(JSON.stringify({ ts: Date.now() / 1000, event, ...fields }));

const env = parseEnv(notifyEnvSchema, process.env);
const sql = createSql(env.DATABASE_URL, { max: 1 });
const now = new Date();
try {
  const raised = await evaluateOperationalAlerts(sql, now);
  const send =
    env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID
      ? telegramSender(env.TELEGRAM_BOT_TOKEN, env.TELEGRAM_CHAT_ID)
      : null;
  const { sent, pending } = await sendPendingAlerts(sql, send, now);
  if (!send && pending) log('notify.no_channel', { pending, hint: 'set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID' });
  log('notify.done', { raised, sent, pending, channel: send ? 'telegram' : 'none' });
} catch (e) {
  const message = (e instanceof Error ? e.message : String(e)).replaceAll(env.TELEGRAM_BOT_TOKEN ?? '\0', '[redacted]');
  log('notify.failed', { error: message });
  process.exitCode = 1;
} finally {
  await sql.end();
}
