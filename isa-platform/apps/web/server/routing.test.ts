import { describe, expect, it } from 'vitest';
import { resolveApi } from '../vite.config';

const rel = (r: ReturnType<typeof resolveApi>) => r && { file: r.file.replace(/^.*\/api\//, 'api/'), params: r.params };

describe('dev server routing mirrors Vercel file-system routes', () => {
  it.each([
    ['/api/overview', 'api/overview.ts', {}],
    ['/api/holdings', 'api/holdings/index.ts', {}],
    ['/api/holdings/VWRL.L', 'api/holdings/[ticker].ts', { ticker: 'VWRL.L' }],
    ['/api/journal', 'api/journal/index.ts', {}],
    ['/api/journal/12/reconsider', 'api/journal/[id]/reconsider.ts', { id: '12' }],
    ['/api/journal/12/review', 'api/journal/[id]/review.ts', { id: '12' }],
    ['/api/watchlist', 'api/watchlist/index.ts', {}],
    ['/api/watchlist/SWAT', 'api/watchlist/[ticker].ts', { ticker: 'SWAT' }],
    ['/api/policy', 'api/policy.ts', {}],
  ])('%s → %s', (path, file, params) => {
    expect(rel(resolveApi(path))).toEqual({ file, params });
  });

  it('returns null for unknown paths', () => {
    expect(resolveApi('/api/nope')).toBeNull();
    expect(resolveApi('/api/journal/12/nope')).toBeNull();
  });
});
