import { createTestDatabase, hasTestDatabase, type TestDatabase } from '@isa/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatGate3, gate3Report, scheduledSlots } from './gate3';

const TO = new Date('2026-12-07T23:59:00Z');

describe('scheduledSlots', () => {
  it('six a weekday, none at weekends', () => {
    const week = scheduledSlots(new Date('2026-11-30T00:00:00Z'), new Date('2026-12-07T00:00:00Z'));
    expect(week).toHaveLength(30);
    expect(week[0]!.toISOString()).toBe('2026-11-30T07:37:00.000Z');
    expect(week.every((s) => s.getUTCDay() >= 1 && s.getUTCDay() <= 5)).toBe(true);
  });
});

describe.skipIf(!hasTestDatabase)('Gate 3 report (real Postgres)', () => {
  let db: TestDatabase;
  let slots: Date[];
  beforeAll(async () => {
    db = await createTestDatabase();
    const [inst] = await db.sql<{ id: string }[]>`
      insert into instruments (ticker, broker_ticker, name, currency) values ('ONE', 'ONE_EQ', 'One (fixture)', 'GBP')
      returning id`;
    slots = scheduledSlots(new Date(TO.getTime() - 34 * 86_400_000), TO);
    // A month in which every scheduled run worked: a collect, its snapshot two minutes later, then a compute.
    const runs = slots.flatMap((s) => [
      { kind: 'collect', status: 'ok', started_at: s, finished_at: new Date(s.getTime() + 60_000) },
      {
        kind: 'compute',
        status: 'ok',
        started_at: new Date(s.getTime() + 180_000),
        finished_at: new Date(s.getTime() + 240_000),
      },
    ]);
    await db.sql`insert into ingest_runs ${db.sql(runs)}`;
    const snaps = slots.map((s) => ({
      captured_at: new Date(s.getTime() + 120_000),
      instrument_id: inst!.id,
      quantity: 1,
      avg_price: 1,
      current_price: 1,
      currency: 'GBP',
      fx_rate_to_gbp: 1,
    }));
    await db.sql`insert into position_snapshots ${db.sql(snaps)}`;
  });
  afterAll(() => db?.drop());

  it('passes a month in which every scheduled collection produced a snapshot', async () => {
    const r = await gate3Report(db.sql, TO);
    expect(r.passed, formatGate3(r)).toBe(true);
    expect(r.slotsCollected).toBe(r.slots);
    expect(r.weekdays).toBe(21); // 10 Nov to 7 Dec
    expect(r.maxHoursBehind).toBeLessThan(2); // only the last slot, 22:37, is not yet due its snapshot
  });

  it('still passes with one missed slot, and lists it', async () => {
    await db.sql`delete from position_snapshots where captured_at = '2026-11-18T13:39:00Z'`;
    const r = await gate3Report(db.sql, TO);
    expect(r.passed).toBe(true);
    expect(r.missedSlots).toEqual(['2026-11-18 13:37']);
  });

  it('fails when a whole weekday is lost, which is also twelve hours behind schedule', async () => {
    await db.sql`delete from position_snapshots where captured_at::date = '2026-11-25'`;
    await db.sql`update ingest_runs set status = 'failed' where started_at::date = '2026-11-25' and kind = 'collect'`;
    const r = await gate3Report(db.sql, TO);
    expect(r.passed).toBe(false);
    expect(r.weekdaysWithoutData).toEqual(['2026-11-25']);
    expect(r.maxHoursBehind).toBeGreaterThanOrEqual(12);
    expect(r.failedRuns).toBe(6);
    expect(formatGate3(r)).toMatch(/^Gate 3: NOT PASSED/);
  });
});
