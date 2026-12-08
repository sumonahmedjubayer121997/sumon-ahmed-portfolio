import { describe, expect, it } from 'vitest';
import { checkPassword, COOKIE_NAME, createSessionCookie, isAuthenticated } from './session';

const SECRET = 's'.repeat(40);
const now = new Date('2026-12-08T12:00:00Z');

function requestWith(setCookie: string): Request {
  const value = setCookie.split(';')[0]!;
  return new Request('http://localhost/api/overview', { headers: { cookie: `other=1; ${value}` } });
}

describe('session cookie', () => {
  it('is httpOnly, secure and sameSite=strict', () => {
    const c = createSessionCookie(SECRET, now);
    expect(c).toMatch(new RegExp(`^${COOKIE_NAME}=v1\\.\\d+\\.`));
    expect(c).toContain('HttpOnly');
    expect(c).toContain('Secure');
    expect(c).toContain('SameSite=Strict');
  });

  it('authenticates until it expires', () => {
    const req = requestWith(createSessionCookie(SECRET, now));
    expect(isAuthenticated(req, SECRET, now)).toBe(true);
    expect(isAuthenticated(req, SECRET, new Date(now.getTime() + 31 * 86_400_000))).toBe(false);
  });

  it('rejects a tampered expiry, a different secret and garbage', () => {
    const cookie = createSessionCookie(SECRET, now);
    const tampered = cookie.replace(/v1\.(\d+)\./, (_, e: string) => `v1.${Number(e) + 1_000_000}.`);
    expect(isAuthenticated(requestWith(tampered), SECRET, now)).toBe(false);
    expect(isAuthenticated(requestWith(cookie), 't'.repeat(40), now)).toBe(false);
    expect(isAuthenticated(requestWith(`${COOKIE_NAME}=nonsense`), SECRET, now)).toBe(false);
    expect(isAuthenticated(new Request('http://localhost/'), SECRET, now)).toBe(false);
  });

  it('checks the password without accepting empty or non-string input', () => {
    expect(checkPassword('correct horse battery', 'correct horse battery')).toBe(true);
    expect(checkPassword('correct horse batterz', 'correct horse battery')).toBe(false);
    expect(checkPassword('', 'correct horse battery')).toBe(false);
    expect(checkPassword(undefined, 'correct horse battery')).toBe(false);
  });
});
