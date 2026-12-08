import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * One user, one secret (docs/DECISIONS.md D-003). A single password check sets a signed session cookie:
 * httpOnly, secure, sameSite=strict. No accounts table, no reset flow, no OAuth.
 *
 * Cookie value: v1.<expiry epoch seconds>.<HMAC-SHA256 of "v1.<expiry>" with SESSION_SECRET, base64url>.
 * Rotating SESSION_SECRET signs every session out.
 */
export const COOKIE_NAME = 'isa_session';
export const SESSION_DAYS = 30;

function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  // Compare fixed-length digests so neither content nor length leaks through timing.
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export function checkPassword(given: unknown, expected: string): boolean {
  return typeof given === 'string' && given.length > 0 && safeEqual(given, expected);
}

export function createSessionCookie(secret: string, now: Date): string {
  const expires = Math.floor(now.getTime() / 1000) + SESSION_DAYS * 86_400;
  const payload = `v1.${expires}`;
  const value = `${payload}.${sign(payload, secret)}`;
  return `${COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_DAYS * 86_400}`;
}

export function clearSessionCookie(): string {
  return `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

function readCookie(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}

export function isAuthenticated(request: Request, secret: string, now: Date): boolean {
  const value = readCookie(request.headers.get('cookie'), COOKIE_NAME);
  if (!value) return false;
  const parts = value.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const [, expires, mac] = parts as [string, string, string];
  if (!/^\d+$/.test(expires) || Number(expires) * 1000 <= now.getTime()) return false;
  return safeEqual(mac, sign(`v1.${expires}`, secret));
}
