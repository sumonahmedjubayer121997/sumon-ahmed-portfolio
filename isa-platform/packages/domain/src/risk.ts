import { gbp, pct, type GBP, type Pct } from './brand';
import { assertFinite, assertFiniteArray, assertSameLength } from './guards';
import { mean, sampleCovariance, sampleStdev } from './stats';

/** Trading days in a year: the annualisation factor for daily data. Calendar days would understate volatility. */
export const TRADING_DAYS_PER_YEAR = 252;

/**
 * Annualised volatility from daily log returns over trading days.
 * σ_annual = σ_daily × √252
 */
export function annualisedVolatility(dailyLogReturns: readonly number[], periodsPerYear = TRADING_DAYS_PER_YEAR): Pct {
  return pct(sampleStdev(dailyLogReturns) * Math.sqrt(periodsPerYear));
}

export type Matrix = number[][];

/**
 * Sample covariance matrix of aligned return series (series[i][t] is asset i on day t), optionally scaled,
 * e.g. by 252 to annualise daily returns.
 */
export function covarianceMatrix(series: readonly (readonly number[])[], scale = 1): Matrix {
  if (series.length === 0) throw new RangeError('need at least one series');
  const n = series[0]!.length;
  series.forEach((s, i) => {
    if (s.length !== n) throw new RangeError(`series[${i}] has ${s.length} observations, expected ${n}`);
  });
  return series.map((a) => series.map((b) => sampleCovariance(a, b) * scale));
}

function assertWeightsAndMatrix(weights: readonly number[], cov: Matrix): void {
  assertFiniteArray(weights, 'weights');
  assertSameLength(weights, cov, 'weights and covariance matrix');
  cov.forEach((row, i) => {
    assertSameLength(weights, row, `covariance row ${i}`);
    assertFiniteArray(row, `cov[${i}]`);
  });
}

/** (Σw)_i for each asset. */
function sigmaTimesWeights(weights: readonly number[], cov: Matrix): number[] {
  return cov.map((row) => row.reduce((s, c, j) => s + c * weights[j]!, 0));
}

/**
 * Portfolio volatility.
 * σ_p = √(Σ_i Σ_j w_i w_j ρ_ij σ_i σ_j) = √(wᵀ Σ w)
 */
export function portfolioVolatility(weights: readonly number[], cov: Matrix): Pct {
  assertWeightsAndMatrix(weights, cov);
  const sw = sigmaTimesWeights(weights, cov);
  const variance = weights.reduce((s, w, i) => s + w * sw[i]!, 0);
  // A covariance matrix is positive semi-definite, so a tiny negative here is rounding, not a real value.
  if (variance < -1e-12) throw new RangeError('covariance matrix is not positive semi-definite');
  return pct(Math.sqrt(Math.max(0, variance)));
}

/**
 * Component contribution of each holding to portfolio volatility. They sum to σ_p (Euler's theorem).
 * MCR_i = (Σw)_i / σ_p,  CCR_i = w_i × MCR_i
 */
export function riskContributions(weights: readonly number[], cov: Matrix): number[] {
  const sigma = portfolioVolatility(weights, cov);
  if (sigma === 0) return weights.map(() => 0);
  const sw = sigmaTimesWeights(weights, cov);
  return weights.map((w, i) => (w * sw[i]!) / sigma);
}

/** Each holding's share of portfolio risk, summing to 1. Undefined, so it throws, for a zero-volatility portfolio. */
export function riskContributionShares(weights: readonly number[], cov: Matrix): Pct[] {
  const sigma = portfolioVolatility(weights, cov);
  if (sigma === 0) throw new RangeError('risk shares are undefined when portfolio volatility is zero');
  return riskContributions(weights, cov).map((c) => pct(c / sigma));
}

/**
 * Effective number of holdings: the number of equal positions with the same concentration.
 * N_eff = 1 / Σ w_i²
 */
export function effectiveNumberOfHoldings(weights: readonly number[]): number {
  assertFiniteArray(weights, 'weights');
  const sumSq = weights.reduce((s, w) => s + w * w, 0);
  if (sumSq === 0) throw new RangeError('weights cannot all be zero');
  return 1 / sumSq;
}

export interface TailRisk {
  /** Value at risk: the loss at the boundary of the worst (1 - confidence) of outcomes, as a positive fraction. */
  var: Pct;
  /** Expected shortfall: the mean loss within that worst tail, as a positive fraction. Always ≥ VaR. */
  es: Pct;
  /** How many observations formed the tail. */
  tailSize: number;
}

/**
 * Historical-simulation VaR and expected shortfall. Never computed from a normal distribution: equity
 * returns have fat tails, and a Gaussian estimate understates them in exactly the conditions that matter.
 *
 * The tail is the worst ⌈(1 - confidence) × n⌉ outcomes; VaR is the smallest loss in it and ES its mean.
 * Losses are reported as positive fractions (0.08 = an 8% loss); a tail of gains reports negative values.
 */
export function historicalTailRisk(returns: readonly number[], confidence = 0.95): TailRisk {
  assertFiniteArray(returns, 'returns');
  assertFinite(confidence, 'confidence');
  if (confidence <= 0 || confidence >= 1) throw new RangeError('confidence must be between 0 and 1');
  const losses = returns.map((r) => -r).sort((a, b) => b - a);
  // (1 - 0.95) × 40 is 2.0000000000000018 in floating point; without the tolerance the tail would take 3.
  const tailSize = Math.max(1, Math.ceil((1 - confidence) * losses.length - 1e-9));
  const tail = losses.slice(0, tailSize);
  return { var: pct(tail[tail.length - 1]!), es: pct(mean(tail)), tailSize };
}

/** Expected shortfall in pounds for a portfolio of the given value. */
export function expectedShortfallGbp(value: GBP, tail: TailRisk): GBP {
  return gbp(value * tail.es);
}

/** Overlapping k-period log returns from daily log returns (they add across time). */
export function rollingSums(values: readonly number[], window: number): number[] {
  assertFiniteArray(values, 'values');
  if (!Number.isInteger(window) || window < 1) throw new RangeError('window must be a positive integer');
  if (values.length < window) throw new RangeError(`need at least ${window} values, got ${values.length}`);
  const out: number[] = [];
  let s = 0;
  for (let i = 0; i < values.length; i++) {
    s += values[i]!;
    if (i >= window) s -= values[i - window]!;
    if (i >= window - 1) out.push(s);
  }
  return out;
}

/** Sharpe ratio = (R_p - r_f) / σ_p, all annual. */
export function sharpe(annualReturn: number, riskFree: number, annualVol: number): number {
  assertFinite(annualReturn, 'annualReturn');
  assertFinite(riskFree, 'riskFree');
  assertFinite(annualVol, 'annualVol');
  if (annualVol <= 0) throw new RangeError('volatility must be positive');
  return (annualReturn - riskFree) / annualVol;
}

/** Downside deviation of periodic returns below a target, annualised. */
export function downsideDeviation(returns: readonly number[], target = 0, periodsPerYear = TRADING_DAYS_PER_YEAR): Pct {
  assertFiniteArray(returns, 'returns', 2);
  const sq = returns.reduce((s, r) => s + Math.min(0, r - target) ** 2, 0);
  return pct(Math.sqrt(sq / (returns.length - 1)) * Math.sqrt(periodsPerYear));
}

/** Sortino ratio = (R_p - r_f) / σ_downside, all annual. */
export function sortino(annualReturn: number, riskFree: number, annualDownsideDeviation: number): number {
  return sharpe(annualReturn, riskFree, annualDownsideDeviation);
}

/** Weights from position values: each value's share of the total. They sum to 1. */
export function weightsFromValues(values: readonly number[]): Pct[] {
  assertFiniteArray(values, 'values');
  values.forEach((v, i) => {
    if (v < 0) throw new RangeError(`values[${i}] cannot be negative`);
  });
  const total = values.reduce((s, v) => s + v, 0);
  if (total <= 0) throw new RangeError('total value must be positive');
  return values.map((v) => pct(v / total));
}
