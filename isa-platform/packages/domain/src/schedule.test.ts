import { describe, expect, it } from 'vitest';
import { londonDate } from './dates';
import { isStale, lastScheduledRun } from './schedule';

const at = (s: string) => new Date(s);

describe('lastScheduledRun', () => {
  it('finds the slot earlier the same day', () => {
    expect(lastScheduledRun(at('2026-12-08T14:00:00Z')).toISOString()).toBe('2026-12-08T13:37:00.000Z');
  });

  it('includes a slot at exactly the current minute', () => {
    expect(lastScheduledRun(at('2026-12-08T13:37:00Z')).toISOString()).toBe('2026-12-08T13:37:00.000Z');
  });

  it('goes back to the previous evening before the first slot', () => {
    expect(lastScheduledRun(at('2026-12-08T06:00:00Z')).toISOString()).toBe('2026-12-07T22:37:00.000Z');
  });

  it('skips the weekend: Sunday evening points at Friday 22:37', () => {
    // 2026-12-13 is a Sunday.
    expect(lastScheduledRun(at('2026-12-13T20:00:00Z')).toISOString()).toBe('2026-12-11T22:37:00.000Z');
  });
});

describe('isStale', () => {
  it('is fresh shortly after a run, and while the next run is still within its grace period', () => {
    expect(isStale(at('2026-12-08T13:41:00Z'), at('2026-12-08T14:00:00Z'))).toBe(false);
    expect(isStale(at('2026-12-08T13:41:00Z'), at('2026-12-08T17:30:00Z'))).toBe(false);
  });

  it('is stale once a run is more than two hours overdue', () => {
    expect(isStale(at('2026-12-08T13:41:00Z'), at('2026-12-08T18:40:00Z'))).toBe(true);
  });

  it('is not stale over a weekend with no runs scheduled', () => {
    expect(isStale(at('2026-12-11T22:41:00Z'), at('2026-12-13T20:00:00Z'))).toBe(false);
  });
});

describe('londonDate', () => {
  it('uses the London calendar day, which differs from UTC late in a summer evening', () => {
    expect(londonDate(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02');
    expect(londonDate(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-01');
  });
});
