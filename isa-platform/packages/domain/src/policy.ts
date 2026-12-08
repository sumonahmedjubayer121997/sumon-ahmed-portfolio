import type { GBP, Pct } from './brand';
import { formatGbp, formatPct } from './format';

/** A policy version's limits. Every share is a decimal fraction (0.12 = 12%). */
export interface PolicyLimits {
  maxPositionAtCost: Pct;
  maxPositionAfterGrowth: Pct;
  maxSector: Pct;
  maxSatellitesTotal: Pct;
  maxSatelliteCount: number;
  minPositionGbp: GBP;
  /** Allowed distance between a holding's weight and its target, as a fraction (0.05 = 5 percentage points). */
  rebalanceBand: Pct;
}

export interface PolicyHolding {
  instrumentId: number;
  ticker: string;
  valueGbp: GBP;
  weight: Pct;
  weightAtCost: Pct;
  sector: string | null;
  isCore: boolean;
  /** Target weight under the policy, or null when the policy sets no targets at all. */
  target: Pct | null;
}

export type BreachRule =
  | 'position_cap_cost'
  | 'position_cap_growth'
  | 'sector_cap'
  | 'satellites_total'
  | 'satellite_count'
  | 'min_position'
  | 'drift_band';

export interface Breach {
  rule: BreachRule;
  /** The holding concerned, or null for portfolio-wide rules (sector, satellites). */
  instrumentId: number | null;
  /** The ticker, sector name or "Satellites". */
  subject: string;
  limit: number;
  actual: number;
  /** One sentence naming the holding, the limit and the amount. */
  message: string;
}

/**
 * Evaluates every policy rule against the current holdings. Pure: the computation job stores the result, and
 * the overview reads it, so the verdict is computed in exactly one place.
 *
 * Core-satellite semantics (docs/DECISIONS.md D-016): position caps and the sector ceiling apply to
 * satellites, the individual positions. A diversified core fund is governed by its target and the
 * rebalancing band instead; capping a global index fund at 10% would make every sensible portfolio breach.
 * The minimum position size and the drift band apply to every holding.
 *
 * Holdings with no sector are left out of the sector rule rather than pooled into an "unknown" sector that
 * could breach on its own.
 */
export function evaluatePolicy(holdings: readonly PolicyHolding[], limits: PolicyLimits): Breach[] {
  const breaches: Breach[] = [];

  for (const h of holdings) {
    if (!h.isCore && h.weightAtCost > limits.maxPositionAtCost) {
      breaches.push({
        rule: 'position_cap_cost',
        instrumentId: h.instrumentId,
        subject: h.ticker,
        limit: limits.maxPositionAtCost,
        actual: h.weightAtCost,
        message: `${h.ticker} is ${formatPct(h.weightAtCost)} of the portfolio at cost; the cap at cost is ${formatPct(limits.maxPositionAtCost)}.`,
      });
    }
    if (!h.isCore && h.weight > limits.maxPositionAfterGrowth) {
      breaches.push({
        rule: 'position_cap_growth',
        instrumentId: h.instrumentId,
        subject: h.ticker,
        limit: limits.maxPositionAfterGrowth,
        actual: h.weight,
        message: `${h.ticker} is ${formatPct(h.weight)} of the portfolio; the cap after growth is ${formatPct(limits.maxPositionAfterGrowth)}.`,
      });
    }
    if (h.valueGbp < limits.minPositionGbp) {
      breaches.push({
        rule: 'min_position',
        instrumentId: h.instrumentId,
        subject: h.ticker,
        limit: limits.minPositionGbp,
        actual: h.valueGbp,
        message: `${h.ticker} is worth ${formatGbp(h.valueGbp)}, below the minimum position of ${formatGbp(limits.minPositionGbp)}.`,
      });
    }
  }

  const hasTargets = holdings.some((h) => h.target !== null);
  if (hasTargets) {
    for (const h of holdings) {
      const target = h.target ?? 0;
      const drift = h.weight - target;
      if (Math.abs(drift) > limits.rebalanceBand) {
        breaches.push({
          rule: 'drift_band',
          instrumentId: h.instrumentId,
          subject: h.ticker,
          limit: limits.rebalanceBand,
          actual: drift,
          message: `${h.ticker} is ${formatPct(h.weight)} against a target of ${formatPct(target)}, outside the ${formatPct(limits.rebalanceBand)} band.`,
        });
      }
    }
  }

  const bySector = new Map<string, number>();
  for (const h of holdings) {
    if (h.sector && !h.isCore) bySector.set(h.sector, (bySector.get(h.sector) ?? 0) + h.weight);
  }
  for (const [sector, weight] of [...bySector].sort(([a], [b]) => a.localeCompare(b))) {
    if (weight > limits.maxSector) {
      breaches.push({
        rule: 'sector_cap',
        instrumentId: null,
        subject: sector,
        limit: limits.maxSector,
        actual: weight,
        message: `${sector} is ${formatPct(weight)} of the portfolio; the sector ceiling is ${formatPct(limits.maxSector)}.`,
      });
    }
  }

  const satellites = holdings.filter((h) => !h.isCore);
  const satelliteWeight = satellites.reduce((s, h) => s + h.weight, 0);
  if (satelliteWeight > limits.maxSatellitesTotal) {
    breaches.push({
      rule: 'satellites_total',
      instrumentId: null,
      subject: 'Satellites',
      limit: limits.maxSatellitesTotal,
      actual: satelliteWeight,
      message: `Satellites are ${formatPct(satelliteWeight)} of the portfolio; the limit is ${formatPct(limits.maxSatellitesTotal)}.`,
    });
  }
  if (satellites.length > limits.maxSatelliteCount) {
    breaches.push({
      rule: 'satellite_count',
      instrumentId: null,
      subject: 'Satellites',
      limit: limits.maxSatelliteCount,
      actual: satellites.length,
      message: `There are ${satellites.length} satellite holdings; the limit is ${limits.maxSatelliteCount}.`,
    });
  }

  return breaches;
}

/** A stable key for a breach, used to notify once when it first appears rather than on every run. */
export function breachKey(b: Pick<Breach, 'rule' | 'instrumentId' | 'subject'>): string {
  return `${b.rule}:${b.instrumentId ?? b.subject}`;
}
