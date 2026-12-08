import { pct, type Pct } from './brand';
import { assertFinite } from './guards';

/**
 * Converts an annual rate to the equivalent rate per period.
 * r_period = (1 + r_annual)^(1/m) - 1
 *
 * Never divide an annual rate by the number of periods: that simple-interest shortcut overstates the
 * period rate, and the result is always plausible enough to go unnoticed.
 */
export function toPeriodRate(annual: number, periodsPerYear: number): Pct {
  assertFinite(annual, 'annual');
  if (annual <= -1) throw new RangeError('annual rate must be greater than -100%');
  if (!Number.isInteger(periodsPerYear) || periodsPerYear <= 0) {
    throw new RangeError('periodsPerYear must be a positive integer');
  }
  return pct(Math.pow(1 + annual, 1 / periodsPerYear) - 1);
}

/** FV = PV × (1 + r)^n */
export function futureValue(presentValue: number, rate: number, periods: number): number {
  assertFinite(presentValue, 'presentValue');
  assertFinite(rate, 'rate');
  assertFinite(periods, 'periods');
  if (rate <= -1) throw new RangeError('rate must be greater than -100%');
  if (periods < 0) throw new RangeError('periods cannot be negative');
  return presentValue * Math.pow(1 + rate, periods);
}

/** PV = FV / (1 + r)^n */
export function presentValue(futureVal: number, rate: number, periods: number): number {
  assertFinite(futureVal, 'futureValue');
  assertFinite(rate, 'rate');
  assertFinite(periods, 'periods');
  if (rate <= -1) throw new RangeError('rate must be greater than -100%');
  if (periods < 0) throw new RangeError('periods cannot be negative');
  return futureVal / Math.pow(1 + rate, periods);
}

/**
 * Future value of a regular contribution paid at the end of each period.
 * FV = PMT × ((1 + r)^n - 1) / r, and PMT × n when r = 0.
 * The rate must be per period: convert an annual rate with toPeriodRate first.
 */
export function futureValueAnnuity(payment: number, ratePerPeriod: number, periods: number): number {
  assertFinite(payment, 'payment');
  assertFinite(ratePerPeriod, 'ratePerPeriod');
  if (!Number.isInteger(periods) || periods < 0) throw new RangeError('periods must be a non-negative integer');
  if (ratePerPeriod <= -1) throw new RangeError('rate must be greater than -100%');
  if (ratePerPeriod === 0) return payment * periods;
  return (payment * (Math.pow(1 + ratePerPeriod, periods) - 1)) / ratePerPeriod;
}

/**
 * Compound annual growth rate.
 * CAGR = (V_end / V_begin)^(1/n) - 1
 */
export function cagr(begin: number, end: number, years: number): Pct {
  assertFinite(begin, 'begin');
  assertFinite(end, 'end');
  assertFinite(years, 'years');
  if (begin <= 0) throw new RangeError('begin must be positive');
  if (years <= 0) throw new RangeError('years must be positive');
  if (end < 0) throw new RangeError('end cannot be negative');
  return pct(Math.pow(end / begin, 1 / years) - 1);
}

/**
 * Real return after inflation (the Fisher relation).
 * r_real = (1 + r_nominal) / (1 + i) - 1
 */
export function realReturn(nominal: number, inflation: number): Pct {
  assertFinite(nominal, 'nominal');
  assertFinite(inflation, 'inflation');
  if (inflation <= -1) throw new RangeError('inflation must be greater than -100%');
  return pct((1 + nominal) / (1 + inflation) - 1);
}

/**
 * Share of the final value lost to an annual cost over n years.
 * Fee drag = 1 - ((1 + r - c) / (1 + r))^n
 */
export function feeDrag(grossReturn: number, annualCost: number, years: number): Pct {
  assertFinite(grossReturn, 'grossReturn');
  assertFinite(annualCost, 'annualCost');
  assertFinite(years, 'years');
  if (grossReturn <= -1) throw new RangeError('grossReturn must be greater than -100%');
  if (years < 0) throw new RangeError('years cannot be negative');
  return pct(1 - Math.pow((1 + grossReturn - annualCost) / (1 + grossReturn), years));
}
