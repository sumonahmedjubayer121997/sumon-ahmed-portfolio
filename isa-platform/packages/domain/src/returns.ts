import { pct, type Pct } from './brand';
import { assertFinite, assertFiniteArray } from './guards';

/**
 * Simple (total) return over one period, including income.
 * R = (P1 - P0 + D) / P0
 */
export function simpleReturn(p0: number, p1: number, income = 0): Pct {
  assertFinite(p0, 'p0');
  assertFinite(p1, 'p1');
  assertFinite(income, 'income');
  if (p0 <= 0) throw new RangeError('p0 must be positive');
  return pct((p1 - p0 + income) / p0);
}

/**
 * Log return. Use it for anything that adds across time and for all volatility work.
 * r = ln(P1 / P0)
 */
export function logReturn(p0: number, p1: number): number {
  assertFinite(p0, 'p0');
  assertFinite(p1, 'p1');
  if (p0 <= 0 || p1 <= 0) throw new RangeError('prices must be positive');
  return Math.log(p1 / p0);
}

/** Log returns between consecutive prices; n prices give n - 1 returns. */
export function logReturns(prices: readonly number[]): number[] {
  assertFiniteArray(prices, 'prices', 2);
  const out: number[] = [];
  for (let i = 1; i < prices.length; i++) out.push(logReturn(prices[i - 1]!, prices[i]!));
  return out;
}

/**
 * Time-weighted return: judges the investments, independent of when money was added.
 * TWR = Π(1 + R_t) - 1
 */
export function timeWeightedReturn(periodReturns: readonly number[]): Pct {
  assertFiniteArray(periodReturns, 'periodReturns');
  periodReturns.forEach((r, i) => {
    if (r <= -1) throw new RangeError(`periodReturns[${i}] must be greater than -100%`);
  });
  return pct(periodReturns.reduce((acc, r) => acc * (1 + r), 1) - 1);
}

export interface CashFlow {
  date: Date;
  /** Negative for money in (contributions, purchases), positive for money out (the final value, withdrawals). */
  amount: number;
}

const MS_PER_YEAR = 365.25 * 24 * 60 * 60 * 1000;

/** Net present value of dated flows at an annual rate, discounted to the earliest flow. */
export function npv(flows: readonly CashFlow[], rate: number): number {
  const t0 = Math.min(...flows.map((f) => f.date.getTime()));
  return flows.reduce((s, f) => s + f.amount / Math.pow(1 + rate, (f.date.getTime() - t0) / MS_PER_YEAR), 0);
}

/**
 * Money-weighted return (XIRR): the annual rate r at which the NPV of all flows is zero. This is the figure
 * that corresponds to money in your pocket for a regular contributor.
 *
 * Solved by bisection rather than Newton-Raphson: slower, but it cannot diverge and produce a confident
 * wrong answer on irregular flows. It needs a sign change between -99.99% and +1000%, and throws without one.
 */
export function xirr(flows: readonly CashFlow[]): Pct {
  if (flows.length < 2) throw new RangeError('need at least two flows');
  flows.forEach((f, i) => {
    assertFinite(f.amount, `flows[${i}].amount`);
    if (Number.isNaN(f.date.getTime())) throw new RangeError(`flows[${i}].date is invalid`);
  });
  if (!flows.some((f) => f.amount < 0) || !flows.some((f) => f.amount > 0)) {
    throw new RangeError('flows need at least one negative and one positive amount');
  }

  let lo = -0.9999;
  let hi = 10;
  let fLo = npv(flows, lo);
  const fHi = npv(flows, hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi) || fLo * fHi > 0) {
    throw new RangeError('no sign change in NPV between -99.99% and +1000%; check the flows');
  }
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(flows, mid);
    if (fMid === 0) return pct(mid);
    if (Math.sign(fMid) === Math.sign(fLo)) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
    }
  }
  return pct((lo + hi) / 2);
}

/**
 * Drawdown at each point, measured from the running maximum. Always ≤ 0.
 * DD_t = (P_t - max_{s≤t} P_s) / max_{s≤t} P_s
 */
export function drawdowns(values: readonly number[]): Pct[] {
  assertFiniteArray(values, 'values');
  let peak = -Infinity;
  return values.map((v, i) => {
    if (v <= 0) throw new RangeError(`values[${i}] must be positive`);
    peak = Math.max(peak, v);
    return pct(v / peak - 1);
  });
}

/** The deepest drawdown in a series: a value ≤ 0, where -0.29 means 29% below the previous peak. */
export function maxDrawdown(values: readonly number[]): Pct {
  return pct(Math.min(...drawdowns(values)));
}

/**
 * Gain needed to recover from a drawdown.
 * Recovery = 1 / (1 - |DD|) - 1
 */
export function recoveryNeeded(drawdown: number): Pct {
  assertFinite(drawdown, 'drawdown');
  const depth = Math.abs(drawdown);
  if (depth >= 1) throw new RangeError('a drawdown of 100% cannot be recovered');
  return pct(1 / (1 - depth) - 1);
}
