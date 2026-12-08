import { describe, expect, it } from 'vitest';
import { redactKeys, scrubEvent } from './monitoring';

describe('error report scrubbing', () => {
  it('drops cookies, the Authorization header, the request body and the user', () => {
    const out = scrubEvent({
      request: {
        headers: { Authorization: 'Basic abc', Cookie: 'isa_session=v1.x', 'User-Agent': 'test' },
        cookies: { isa_session: 'v1.x' },
        data: '{"password":"correct horse"}',
      },
      user: { ip_address: '203.0.113.7' },
    });
    expect(out.request?.headers).toEqual({ 'User-Agent': 'test' });
    expect(out.request?.cookies).toBeUndefined();
    expect(out.request?.data).toBeUndefined();
    expect(out.user).toBeUndefined();
    expect(JSON.stringify(out)).not.toMatch(/abc|v1\.x|correct horse|203\.0\.113/);
  });

  it('redacts sensitive keys at any depth in extra, contexts, tags and breadcrumbs', () => {
    const out = scrubEvent({
      extra: { apiKey: 'k', nested: { apiSecret: 's', ticker: 'SGLB.L' } },
      contexts: { state: { sessionToken: 't' } },
      tags: { where: 'Risk' },
      breadcrumbs: [{ data: { url: '/api/risk', authorization: 'x' } }],
    });
    expect(out.extra).toEqual({ apiKey: '[redacted]', nested: { apiSecret: '[redacted]', ticker: 'SGLB.L' } });
    expect(out.contexts).toEqual({ state: { sessionToken: '[redacted]' } });
    expect(out.tags).toEqual({ where: 'Risk' });
    expect(out.breadcrumbs).toEqual([{ data: { url: '/api/risk', authorization: '[redacted]' } }]);
  });

  it('leaves values that are not objects alone', () => {
    expect(redactKeys('password')).toBe('password');
    expect(redactKeys([{ secret: 1 }])).toEqual([{ secret: '[redacted]' }]);
  });
});
