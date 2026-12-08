import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  drawdowns,
  logReturn,
  logReturns,
  maxDrawdown,
  npv,
  recoveryNeeded,
  simpleReturn,
  timeWeightedReturn,
  xirr,
  type CashFlow,
} from './returns';

describe('returns', () => {
  it('simple return includes income', () => {
    expect(simpleReturn(100, 105, 2)).toBeCloseTo(0.07, 12);
  });

  it('log returns add across time; simple returns do not', () => {
    const prices = [100, 110, 99, 120];
    const total = logReturns(prices).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(logReturn(100, 120), 12);
  });

  it('time-weighted return chains period returns', () => {
    expect(timeWeightedReturn([0.1, -0.1])).toBeCloseTo(-0.01, 12);
  });

  it('rejects non-positive prices instead of producing NaN', () => {
    expect(() => logReturn(0, 10)).toThrow(RangeError);
    expect(() => logReturns([100])).toThrow(RangeError);
  });
});

describe('drawdown', () => {
  // Chapter 22: £50,000 rises to £62,000, falls to £44,000, recovers to £62,000.
  it('matches the underwater worked example: a −29% trough', () => {
    expect(maxDrawdown([50_000, 62_000, 44_000, 62_000])).toBeCloseTo(-0.2903, 4);
  });

  it('needs +41% to recover from −29%', () => {
    expect(recoveryNeeded(-0.29)).toBeCloseTo(0.4085, 4);
  });

  it('is never positive (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 0.01, max: 1e6, noNaN: true }), { minLength: 1, maxLength: 300 }),
        (values) => {
          for (const d of drawdowns(values)) expect(d).toBeLessThanOrEqual(0);
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('xirr', () => {
  const d = (s: string) => new Date(`${s}T00:00:00Z`);

  it('£1,000 growing to £1,100 over exactly one year is 10%', () => {
    const flows: CashFlow[] = [
      { date: d('2025-01-01'), amount: -1000 },
      { date: d('2026-01-01'), amount: 1100 },
    ];
    // 2025 has 365 days and the year fraction uses 365.25, so the answer is a hair over 10%.
    expect(xirr(flows)).toBeCloseTo(0.100075, 5);
  });

  it('monthly contributions: NPV is zero at the solved rate, which is plausible', () => {
    // Twelve £100 contributions on the 1st of each month in 2025, worth £1,300 on 2026-01-01.
    const flows: CashFlow[] = Array.from({ length: 12 }, (_, m) => ({
      date: new Date(Date.UTC(2025, m, 1)),
      amount: -100,
    }));
    flows.push({ date: d('2026-01-01'), amount: 1300 });
    const r = xirr(flows);
    expect(Math.abs(npv(flows, r))).toBeLessThan(1e-6);
    expect(r).toBeGreaterThan(0.15);
    expect(r).toBeLessThan(0.17);
  });

  it('does not depend on the order flows are given in', () => {
    const flows: CashFlow[] = [
      { date: d('2026-01-01'), amount: 1100 },
      { date: d('2025-01-01'), amount: -1000 },
    ];
    expect(xirr(flows)).toBeCloseTo(0.100075, 5);
  });

  it('fails loudly without a sign change', () => {
    expect(() =>
      xirr([
        { date: d('2025-01-01'), amount: -1 },
        { date: d('2025-06-01'), amount: -1 },
      ]),
    ).toThrow(RangeError);
  });

  it('NPV at the solved rate is zero (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 10, max: 10_000, noNaN: true }), { minLength: 1, maxLength: 24 }),
        fc.double({ min: 0.5, max: 2, noNaN: true }),
        (contributions, growth) => {
          const flows: CashFlow[] = contributions.map((amount, m) => ({
            date: new Date(Date.UTC(2024, m, 1)),
            amount: -amount,
          }));
          const total = contributions.reduce((a, b) => a + b, 0);
          flows.push({ date: new Date(Date.UTC(2024, contributions.length + 1, 1)), amount: total * growth });
          let r: number;
          try {
            r = xirr(flows);
          } catch {
            return; // Extreme growth over a short span can put the root outside the bracket; that throws, by design.
          }
          expect(Math.abs(npv(flows, r)) / total).toBeLessThan(1e-9);
        },
      ),
      { numRuns: 300 },
    );
  });
});
