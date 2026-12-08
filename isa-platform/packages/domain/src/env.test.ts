import { describe, expect, it } from 'vitest';
import { apiEnvSchema, EnvError, parseEnv } from './env';

describe('parseEnv', () => {
  const valid = {
    DATABASE_URL: 'postgres://u:p@localhost:5432/isa',
    APP_PASSWORD: 'correct horse battery',
    SESSION_SECRET: 'x'.repeat(32),
  };

  it('accepts a complete environment', () => {
    expect(parseEnv(apiEnvSchema, valid).DATABASE_URL).toBe(valid.DATABASE_URL);
  });

  it('fails immediately, listing every problem, when variables are missing or wrong', () => {
    try {
      parseEnv(apiEnvSchema, { DATABASE_URL: 'mysql://nope', APP_PASSWORD: '' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(EnvError);
      const message = (e as Error).message;
      expect(message).toContain('DATABASE_URL');
      expect(message).toContain('APP_PASSWORD');
      expect(message).toContain('SESSION_SECRET');
    }
  });
});
