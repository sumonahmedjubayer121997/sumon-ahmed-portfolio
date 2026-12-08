import { ALERT_RULES, SCREENS, type ScreenName, type UsageData } from '@isa/domain';
import type { Sql } from '@isa/db';
import { HttpError } from '../http';

const SINCE_DAYS = 90;

/**
 * Self-observation (guide chapter 32): how often each screen is opened, and how often each alert rule fires.
 * After three months, a screen nobody opens and a rule that never fired are both worth a decision. Stored in this
 * database, shown only on Settings, never sent anywhere.
 */
export async function getUsage(sql: Sql, now: Date): Promise<{ data: UsageData }> {
  const since = new Date(now.getTime() - SINCE_DAYS * 86_400_000);
  const views = await sql<{ screen: string; views: number; last: string | null }[]>`
    select screen, sum(views)::int as views, max(day)::text as last
    from screen_views where day >= ${since}::date group by screen`;
  const fired = await sql<{ rule: string; fired: number; last: Date | null }[]>`
    select rule, count(*)::int as fired, max(fired_at) as last from alerts group by rule`;
  const v = new Map(views.map((r) => [r.screen, r]));
  const f = new Map(fired.map((r) => [r.rule, r]));
  const rules = [...new Set([...ALERT_RULES, ...fired.map((r) => r.rule)])];
  return {
    data: {
      sinceDays: SINCE_DAYS,
      screens: SCREENS.map((screen) => ({
        screen,
        views: v.get(screen)?.views ?? 0,
        lastOpened: v.get(screen)?.last ?? null,
      })).sort((a, b) => b.views - a.views),
      alerts: rules
        .map((rule) => ({
          rule,
          fired: f.get(rule)?.fired ?? 0,
          lastFired: f.get(rule)?.last?.toISOString() ?? null,
        }))
        .sort((a, b) => b.fired - a.fired),
    },
  };
}

export async function recordScreenView(sql: Sql, now: Date, body: unknown): Promise<void> {
  const screen = typeof body === 'object' && body !== null ? (body as { screen?: unknown }).screen : undefined;
  if (typeof screen !== 'string' || !(SCREENS as readonly string[]).includes(screen)) {
    throw new HttpError('BAD_REQUEST', `screen must be one of: ${SCREENS.join(', ')}.`);
  }
  await sql`
    insert into screen_views (day, screen, views) values (${now}::date, ${screen as ScreenName}, 1)
    on conflict (day, screen) do update set views = screen_views.views + 1`;
}
