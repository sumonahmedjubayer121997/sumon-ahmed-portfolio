import { z } from 'zod';

/**
 * Environment schemas, parsed once at startup so a missing variable fails immediately with a readable
 * message instead of surfacing as an authentication error at three in the morning.
 *
 * The broker key is deliberately absent from every schema here: only apps/collector (Python) reads it,
 * and scripts/check-secrets.mjs fails the lint if it is mentioned anywhere under apps/web.
 */

const databaseUrl = z
  .string()
  .min(1, 'is missing')
  .refine((s) => /^postgres(ql)?:\/\//.test(s), 'must be a postgres:// URL');

/** The scheduled computation job (apps/compute). */
export const computeEnvSchema = z.object({
  DATABASE_URL: databaseUrl,
  CODE_VERSION: z.string().min(1).optional(),
});

/** The notifier (apps/compute/src/notify-main.ts). Telegram is optional: both values or neither (D-010). */
export const notifyEnvSchema = z
  .object({
    DATABASE_URL: databaseUrl,
    TELEGRAM_BOT_TOKEN: z
      .string()
      .regex(/^\d+:[\w-]{20,}$/, 'must look like 123456:ABC… from @BotFather')
      .optional(),
    TELEGRAM_CHAT_ID: z
      .string()
      .regex(/^-?\d+$/, 'must be a numeric chat id')
      .optional(),
  })
  .refine((e) => Boolean(e.TELEGRAM_BOT_TOKEN) === Boolean(e.TELEGRAM_CHAT_ID), {
    message: 'set both TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID, or neither',
    path: ['TELEGRAM_CHAT_ID'],
  });

/** The API functions that sit beside the web app. */
export const apiEnvSchema = z.object({
  DATABASE_URL: databaseUrl,
  APP_PASSWORD: z.string().min(12, 'must be at least 12 characters'),
  SESSION_SECRET: z.string().min(32, 'must be at least 32 characters'),
  CODE_VERSION: z.string().min(1).optional(),
});

export type ComputeEnv = z.infer<typeof computeEnvSchema>;
export type NotifyEnv = z.infer<typeof notifyEnvSchema>;
export type ApiEnv = z.infer<typeof apiEnvSchema>;

export class EnvError extends Error {
  override name = 'EnvError';
}

/** Parses an environment against a schema, throwing one message that lists every problem. */
export function parseEnv<S extends z.ZodType>(schema: S, source: Record<string, string | undefined>): z.infer<S> {
  // Treat empty strings (an unfilled line in .env) as missing.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ''));
  const result = schema.safeParse(cleaned);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => {
        const key = i.path.join('.') || '(root)';
        return `  ${key}: ${cleaned[key] === undefined ? 'is missing' : i.message}`;
      })
      .join('\n');
    throw new EnvError(`Invalid environment:\n${problems}`);
  }
  return result.data;
}
