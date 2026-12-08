import { describe, expect, it } from 'vitest';
import { cagr, feeDrag, futureValue, futureValueAnnuity, presentValue, realReturn, toPeriodRate } from './growth';

// Known answers from the guide's worked examples (Chapter 9 and Chapter 28).
describe('future value of regular contributions', () => {
  it('matches the worked example: £400/month, 25 years, 6.5% annual', () => {
    const rm = toPeriodRate(0.065, 12);
    expect(rm).toBeCloseTo(0.005262, 6);
    // ±£1: the guide quotes the result to the pound.
    expect(Math.abs(futureValueAnnuity(400, rm, 300) - 290_986)).toBeLessThan(1);
  });

  it('matches it after a 1.2% annual fee (5.3% net)', () => {
    const rm = toPeriodRate(0.053, 12);
    expect(rm).toBeCloseTo(0.004313, 6);
    expect(Math.abs(futureValueAnnuity(400, rm, 300) - 244_544)).toBeLessThan(1);
  });

  it('rejects the simple-interest shortcut', () => {
    // Dividing the annual rate by 12 overstates the monthly rate.
    expect(0.065 / 12).toBeGreaterThan(toPeriodRate(0.065, 12));
  });

  it('is payment × periods at a zero rate', () => {
    expect(futureValueAnnuity(400, 0, 300)).toBe(120_000);
  });
});

describe('compounding', () => {
  it('future and present value are inverses', () => {
    expect(futureValue(1000, 0.05, 10)).toBeCloseTo(1628.894627, 6);
    expect(presentValue(futureValue(1000, 0.05, 10), 0.05, 10)).toBeCloseTo(1000, 9);
  });
});

describe('cagr', () => {
  it('£50,000 to £62,000 over three years', () => {
    expect(cagr(50_000, 62_000, 3)).toBeCloseTo(0.074337, 6);
  });

  it('throws rather than returning NaN', () => {
    expect(() => cagr(0, 100, 3)).toThrow(RangeError);
    expect(() => cagr(100, 120, 0)).toThrow(RangeError);
    expect(() => cagr(100, -1, 3)).toThrow(RangeError);
    expect(() => cagr(Number.NaN, 100, 3)).toThrow(RangeError);
  });
});

describe('real return and fee drag', () => {
  it('uses the Fisher relation, not subtraction', () => {
    expect(realReturn(0.07, 0.03)).toBeCloseTo(0.038835, 6);
  });

  it('a 1.2% fee on a 6.5% return over 25 years', () => {
    // 1 - (1.053 / 1.065)^25
    expect(feeDrag(0.065, 0.012, 25)).toBeCloseTo(0.246698, 6);
  });
});
