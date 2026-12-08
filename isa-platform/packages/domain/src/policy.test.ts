import { describe, expect, it } from 'vitest';
import { gbp, pct } from './brand';
import { breachKey, evaluatePolicy, type PolicyHolding, type PolicyLimits } from './policy';

const limits: PolicyLimits = {
  maxPositionAtCost: pct(0.1),
  maxPositionAfterGrowth: pct(0.15),
  maxSector: pct(0.35),
  maxSatellitesTotal: pct(0.3),
  maxSatelliteCount: 2,
  minPositionGbp: gbp(500),
  rebalanceBand: pct(0.05),
};

const holding = (over: Partial<PolicyHolding>): PolicyHolding => ({
  instrumentId: 1,
  ticker: 'SAT',
  valueGbp: gbp(10_000),
  weight: pct(0.1),
  weightAtCost: pct(0.1),
  sector: null,
  isCore: false,
  target: null,
  ...over,
});

describe('evaluatePolicy', () => {
  it('returns no breaches for a portfolio inside every limit', () => {
    const holdings = [
      holding({
        instrumentId: 1,
        ticker: 'VWRL',
        weight: pct(0.7),
        weightAtCost: pct(0.7),
        isCore: true,
        target: pct(0.7),
      }),
      holding({ instrumentId: 2, ticker: 'MSFT', weight: pct(0.15), weightAtCost: pct(0.05), target: pct(0.15) }),
      holding({ instrumentId: 3, ticker: 'ASML', weight: pct(0.15), weightAtCost: pct(0.05), target: pct(0.15) }),
    ];
    expect(evaluatePolicy(holdings, limits)).toEqual([]);
  });

  it('caps satellites, not the core: a 70% index fund is governed by its target and band', () => {
    const core = holding({
      ticker: 'VWRL',
      weight: pct(0.7),
      weightAtCost: pct(0.7),
      isCore: true,
      sector: 'Diversified',
    });
    expect(evaluatePolicy([core], limits)).toEqual([]);
    const satellite = holding({ ticker: 'NVDA', weight: pct(0.7), weightAtCost: pct(0.7), sector: 'Technology' });
    expect(evaluatePolicy([satellite], limits).map((b) => b.rule)).toEqual([
      'position_cap_cost',
      'position_cap_growth',
      'sector_cap',
      'satellites_total',
    ]);
  });

  it('names the holding, the limit and the amount', () => {
    const [b] = evaluatePolicy([holding({ ticker: 'NVDA', weight: pct(0.182), weightAtCost: pct(0.05) })], limits);
    expect(b?.rule).toBe('position_cap_growth');
    expect(b?.message).toBe('NVDA is 18.2% of the portfolio; the cap after growth is 15.0%.');
  });

  it('flags drift only when the policy has targets, and treats an unplanned holding as target 0', () => {
    const noTargets = evaluatePolicy([holding({ weight: pct(0.1), weightAtCost: pct(0.05) })], limits);
    expect(noTargets.filter((b) => b.rule === 'drift_band')).toEqual([]);

    const withTargets = evaluatePolicy(
      [
        holding({ instrumentId: 1, weight: pct(0.06), weightAtCost: pct(0.05), target: pct(0.1) }),
        holding({ instrumentId: 2, ticker: 'NEW', weight: pct(0.06), weightAtCost: pct(0.05) }),
      ],
      limits,
    );
    expect(withTargets.filter((b) => b.rule === 'drift_band').map((b) => b.subject)).toEqual(['NEW']);
  });

  it('sums sectors and satellites across holdings', () => {
    const holdings = [
      holding({ instrumentId: 1, ticker: 'A', sector: 'Technology', weight: pct(0.2) }),
      holding({ instrumentId: 2, ticker: 'B', sector: 'Technology', weight: pct(0.2) }),
      holding({ instrumentId: 3, ticker: 'C', sector: 'Energy', weight: pct(0.05) }),
    ];
    const rules = evaluatePolicy(holdings, { ...limits, maxPositionAfterGrowth: pct(0.5) }).map((b) => b.rule);
    expect(rules).toContain('sector_cap');
    expect(rules).toContain('satellites_total');
    expect(rules).toContain('satellite_count');
  });

  it('flags a position below the minimum size', () => {
    const [b] = evaluatePolicy([holding({ valueGbp: gbp(120), weightAtCost: pct(0.05) })], limits);
    expect(b?.rule).toBe('min_position');
  });

  it('gives each breach a stable key', () => {
    expect(breachKey({ rule: 'sector_cap', instrumentId: null, subject: 'Energy' })).toBe('sector_cap:Energy');
    expect(breachKey({ rule: 'min_position', instrumentId: 7, subject: 'X' })).toBe('min_position:7');
  });
});
