// npm run bench:scale -- [--holdings 20] [--years 10]
//
// What strains as the portfolio and its history grow (guide chapter 35): builds a throwaway database with that many
// holdings and years of daily prices, then times the compute job, the correlation refresh and every screen's
// endpoint. Needs TEST_DATABASE_URL (a server where the user can create databases); nothing else is touched.
import { createTestDatabase } from '@isa/db/testing';
import { loadFixturePolicy, loadFixturePortfolio, type FixtureHolding } from '@isa/db/fixtures';
import type { Context } from '../../web/server/context';
import * as endpoints from '../../web/server/endpoints';
import { createSessionCookie } from '../../web/server/session';
import { computeAll } from './compute';

const arg = (name: string, fallback: number) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
};
const holdingsCount = arg('holdings', 20);
const years = arg('years', 10);
const days = years * 252;

const holdings: FixtureHolding[] = Array.from({ length: holdingsCount }, (_, k) => ({
  ticker: `H${String(k + 1).padStart(2, '0')}`,
  isCore: k < 3,
  sector: ['Technology', 'Energy', 'Health', 'Financials', 'Utilities'][k % 5]!,
  theme: ['Core index', 'Growth', 'Income', 'Defensive'][k % 4]!,
  quantity: 100 + k * 7,
  avgPrice: 90,
  amplitude: 0.004 + (k % 7) * 0.004,
  phase: k * 0.37,
}));

const time = async <T>(fn: () => Promise<T>): Promise<[T, number]> => {
  const t0 = performance.now();
  const r = await fn();
  return [r, performance.now() - t0];
};
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;

const db = await createTestDatabase();
try {
  const [, loadMs] = await time(() => loadFixturePortfolio(db.sql, holdings, days));
  const ids = (await db.sql<{ id: string }[]>`select id from instruments order by id`).map((r) => Number(r.id));
  await loadFixturePolicy(db.sql, Object.fromEntries(ids.map((id) => [id, 1 / ids.length])));
  const [rows] = await db.sql<{ n: string }[]>`select count(*) as n from prices`;
  const [, computeMs] = await time(() => computeAll(db.sql, { codeVersion: 'bench' }));
  const refresh: number[] = [];
  for (let i = 0; i < 3; i++)
    refresh.push((await time(() => db.sql`refresh materialized view concurrently correlation_250d`))[1]);
  const [pairs] = await db.sql<{ n: string }[]>`select count(*) as n from correlation_250d`;

  const env = { APP_PASSWORD: 'bench-password-123', SESSION_SECRET: 'x'.repeat(40) };
  const now = new Date('2026-12-07T18:00:00Z');
  const ctx: Context = { sql: db.sql, env, now: () => now, buildVersion: 'bench' };
  const cookie = createSessionCookie(env.SESSION_SECRET, now).split(';')[0]!;
  const get = (path: string) => new Request(`http://localhost${path}`, { headers: { cookie } });
  const screens: [string, () => Promise<Response>][] = [
    ['overview', () => endpoints.overview(get('/api/overview'), ctx)],
    ['holdings', () => endpoints.holdings(get('/api/holdings'), ctx)],
    ['allocation', () => endpoints.allocation(get('/api/allocation'), ctx)],
    ['risk', () => endpoints.risk(get('/api/risk'), ctx)],
    ['holding detail, ALL', () => endpoints.holdingDetail(get('/api/holdings/H01?range=ALL&ticker=H01'), ctx)],
    ['holding detail, 5Y', () => endpoints.holdingDetail(get('/api/holdings/H01?range=5Y&ticker=H01'), ctx)],
  ];
  const results: string[] = [];
  for (const [name, call] of screens) {
    const ms: number[] = [];
    let bytes = 0;
    for (let i = 0; i < 5; i++) {
      const [res, t] = await time(call);
      if (res.status !== 200) throw new Error(`${name}: ${res.status} ${await res.text()}`);
      bytes = (await res.arrayBuffer()).byteLength;
      ms.push(t);
    }
    results.push(
      `  ${name.padEnd(22)} ${median(ms).toFixed(0).padStart(6)} ms   ${(bytes / 1024).toFixed(0).padStart(5)} KB`,
    );
  }
  console.log(
    `${holdingsCount} holdings, ${years} years: ${Number(rows!.n).toLocaleString()} price rows, ${pairs!.n} correlation pairs`,
  );
  console.log(`  load fixtures          ${loadMs.toFixed(0).padStart(6)} ms`);
  console.log(`  compute job            ${computeMs.toFixed(0).padStart(6)} ms`);
  console.log(`  correlation refresh    ${median(refresh).toFixed(0).padStart(6)} ms (concurrently, median of 3)`);
  console.log('  endpoint (median of 5)    time      body');
  console.log(results.join('\n'));
} finally {
  await db.drop();
}
