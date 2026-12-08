import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  annualisedVolatility,
  covarianceMatrix,
  effectiveNumberOfHoldings,
  historicalTailRisk,
  portfolioVolatility,
  riskContributionShares,
  riskContributions,
  rollingSums,
  weightsFromValues,
  type Matrix,
} from './risk';
import { correlation, sampleStdev } from './stats';

function covFrom(vols: number[], rho: number[][]): Matrix {
  return vols.map((si, i) => vols.map((sj, j) => rho[i]![j]! * si * sj));
}

describe('volatility', () => {
  it('annualises with √252 trading days', () => {
    expect(annualisedVolatility([0.01, -0.01, 0.01, -0.01])).toBeCloseTo(0.011547 * Math.sqrt(252), 5);
  });

  it('calendar-day returns understate volatility (the weekend trap, Chapter 4)', () => {
    const trading = [0.012, -0.008, 0.015, -0.011, 0.009, -0.013, 0.007, -0.01, 0.011, -0.006];
    // The same moves with zero-return weekend days in between, as a calendar-day series would have.
    const calendar = [...trading.slice(0, 5), 0, 0, ...trading.slice(5), 0, 0];
    expect(sampleStdev(calendar)).toBeLessThan(sampleStdev(trading) * 0.9);
  });
});

describe('portfolio volatility', () => {
  const rho = [
    [1, 0.3],
    [0.3, 1],
  ];

  it('two assets: 60/40, σ 20% and 10%, ρ 0.3', () => {
    // σp² = 0.36·0.04 + 0.16·0.01 + 2·0.6·0.4·0.3·0.2·0.1 = 0.01888
    expect(portfolioVolatility([0.6, 0.4], covFrom([0.2, 0.1], rho))).toBeCloseTo(Math.sqrt(0.01888), 10);
  });

  it('has no diversification benefit when ρ = 1', () => {
    const perfect = [
      [1, 1],
      [1, 1],
    ];
    expect(portfolioVolatility([0.6, 0.4], covFrom([0.2, 0.1], perfect))).toBeCloseTo(0.16, 12);
  });

  it('risk shares: the holding driving risk is not always the largest', () => {
    // A 20% position in a volatile asset against an 80% position in a calm one.
    const cov = covFrom(
      [0.45, 0.08],
      [
        [1, 0.2],
        [0.2, 1],
      ],
    );
    const [volatile, calm] = riskContributionShares([0.2, 0.8], cov);
    expect(volatile!).toBeGreaterThan(calm!);
  });
});

describe('concentration', () => {
  it('ten equal holdings: Neff = 10', () => {
    expect(effectiveNumberOfHoldings(Array(10).fill(0.1))).toBeCloseTo(10, 10);
  });

  it('ten holdings, one of them half the portfolio: Neff ≈ 3.6 (Chapter 24)', () => {
    expect(effectiveNumberOfHoldings([0.5, ...Array(9).fill(0.5 / 9)])).toBeCloseTo(3.6, 1);
  });
});

describe('tail risk', () => {
  it('takes the worst 5% of outcomes', () => {
    const returns = [-0.1, -0.05, ...Array(38).fill(0.01)];
    const t = historicalTailRisk(returns, 0.95);
    expect(t.tailSize).toBe(2);
    expect(t.var).toBeCloseTo(0.05, 12);
    expect(t.es).toBeCloseTo(0.075, 12);
  });

  it('builds overlapping 21-day windows from daily log returns', () => {
    expect(rollingSums([1, 2, 3, 4, 5], 3)).toEqual([6, 9, 12]);
  });
});

// ---------- the seven invariants (Chapter 28), as property tests ----------

const arbitraryPortfolio = () =>
  fc.integer({ min: 1, max: 6 }).chain((n) =>
    fc.record({
      returns: fc.array(fc.array(fc.double({ min: -0.1, max: 0.1, noNaN: true }), { minLength: 30, maxLength: 30 }), {
        minLength: n,
        maxLength: n,
      }),
      values: fc.array(fc.double({ min: 1, max: 100_000, noNaN: true }), { minLength: n, maxLength: n }),
    }),
  );

describe('invariants', () => {
  it('weights sum to 1', () => {
    fc.assert(
      fc.property(arbitraryPortfolio(), (p) => {
        expect(weightsFromValues(p.values).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      }),
      { numRuns: 500 },
    );
  });

  it('risk contributions sum to portfolio volatility', () => {
    fc.assert(
      fc.property(arbitraryPortfolio(), (p) => {
        const w = weightsFromValues(p.values);
        const cov = covarianceMatrix(p.returns, 252);
        const total = riskContributions(w, cov).reduce((a, b) => a + b, 0);
        expect(total).toBeCloseTo(portfolioVolatility(w, cov), 8);
      }),
      { numRuns: 500 },
    );
  });

  it('expected shortfall is at least VaR', () => {
    fc.assert(
      fc.property(fc.array(fc.double({ min: -0.5, max: 0.5, noNaN: true }), { minLength: 1, maxLength: 500 }), (r) => {
        const t = historicalTailRisk(r, 0.95);
        expect(t.es).toBeGreaterThanOrEqual(t.var - 1e-15);
      }),
      { numRuns: 500 },
    );
  });

  it('correlation lies in [-1, 1]', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.double({ min: -1, max: 1, noNaN: true }), fc.double({ min: -1, max: 1, noNaN: true })), {
          minLength: 3,
          maxLength: 200,
        }),
        (pairs) => {
          const xs = pairs.map((p) => p[0]);
          const ys = pairs.map((p) => p[1]);
          if (sampleStdev(xs) === 0 || sampleStdev(ys) === 0) return;
          const r = correlation(xs, ys);
          expect(r).toBeGreaterThanOrEqual(-1);
          expect(r).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('portfolio volatility is at most the weighted average of volatilities', () => {
    fc.assert(
      fc.property(arbitraryPortfolio(), (p) => {
        const w = weightsFromValues(p.values);
        const cov = covarianceMatrix(p.returns, 252);
        const weightedAverage = w.reduce((s, wi, i) => s + wi * Math.sqrt(cov[i]![i]!), 0);
        expect(portfolioVolatility(w, cov)).toBeLessThanOrEqual(weightedAverage + 1e-12);
      }),
      { numRuns: 500 },
    );
  });

  // "Drawdown ≤ 0" and "XIRR NPV is zero" live in returns.test.ts.
});
