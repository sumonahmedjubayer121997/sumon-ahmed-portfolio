import type { BreachRule } from './policy';

/**
 * The API contract: one endpoint per screen, every response carrying its provenance.
 * Shared by the API functions and, from Phase 3, the web app.
 */

export interface ApiMeta {
  /** ISO timestamp of the underlying snapshot, or null when nothing has been collected yet. */
  asOf: string | null;
  /** When the derived figures were calculated, or null before the first computation run. */
  computedAt: string | null;
  /** Which build computed the figures (the derived rows' code_version, else this API build). */
  codeVersion: string;
  /** asOf is older than the collection schedule allows. Computed on the server, which knows the schedule. */
  stale: boolean;
  /**
   * Set when the system is working but has nothing (or nothing current) to show. Distinct from an error:
   * NO_DATA means "working, empty"; a 5xx UPSTREAM_DOWN means "broken".
   */
  notice: { code: 'NO_DATA' | 'STALE_DATA'; message: string } | null;
}

export interface ApiResponse<T> {
  data: T;
  meta: ApiMeta;
}

export type ApiErrorCode =
  | 'NO_DATA'
  | 'STALE_DATA'
  | 'UPSTREAM_DOWN'
  | 'NOT_FOUND'
  | 'UNAUTHORISED'
  | 'BAD_REQUEST'
  | 'METHOD_NOT_ALLOWED'
  | 'INTERNAL';

export interface ApiError {
  error: {
    code: ApiErrorCode;
    /** Human-readable, safe to show. */
    message: string;
    /** Developer detail: logged, never displayed. */
    detail?: unknown;
  };
}

// ---------- /api/overview: "Am I inside my policy?" ----------

export interface BreachView {
  rule: BreachRule;
  instrumentId: number | null;
  subject: string;
  limit: number;
  actual: number;
  message: string;
}

export interface OverviewData {
  verdict: {
    /** null when there is no policy in force or no holdings, so no verdict can be given. */
    inPolicy: boolean | null;
    breachCount: number;
    policyVersionId: number | null;
    policyEffectiveFrom: string | null;
  };
  /** Empty when in policy. The screen omits the section entirely rather than showing an empty state. */
  breaches: BreachView[];
  value: {
    totalGbp: number;
    costGbp: number;
    cashGbp: number | null;
    /** Change since the last snapshot of the previous London day, or null without one. */
    changeGbp: number | null;
    changePct: number | null;
    changeSince: string | null;
  } | null;
  holdings: {
    instrumentId: number;
    ticker: string;
    name: string;
    valueGbp: number;
    weight: number;
    /** Last 30 closing prices in the instrument's currency, oldest first. */
    sparkline: number[];
  }[];
  /** What is scheduled in the next seven days. */
  upcoming: { date: string; kind: 'journal_review'; label: string; instrumentId: number | null }[];
}

// ---------- /api/holdings: "What do I own, and in what proportion?" ----------

export interface HoldingRow {
  instrumentId: number;
  ticker: string;
  name: string;
  sector: string | null;
  theme: string | null;
  isCore: boolean;
  currency: string;
  quantity: number;
  avgPrice: number;
  currentPrice: number;
  valueGbp: number;
  costGbp: number;
  unrealisedGbp: number;
  unrealisedPct: number;
  weight: number | null;
  weightAtCost: number | null;
  target: number | null;
  drift: number | null;
  withinBand: boolean | null;
  volAnnualised: number | null;
  riskShare: number | null;
}

export interface HoldingsData {
  holdings: HoldingRow[];
  totals: { valueGbp: number; costGbp: number; unrealisedGbp: number };
}

// ---------- /api/holdings/:ticker: "What is this position, and what changed?" ----------

export type PriceRange = '1M' | '3M' | '6M' | '1Y' | '5Y' | 'MAX';

export interface HoldingDetailData {
  instrument: {
    id: number;
    ticker: string;
    brokerTicker: string | null;
    isin: string | null;
    name: string;
    currency: string;
    sector: string | null;
    theme: string | null;
    isCore: boolean;
  };
  /** null when the instrument is watched or was sold, not currently held. */
  position: HoldingRow | null;
  range: PriceRange;
  prices: {
    date: string;
    close: number;
    closeGbp: number;
    sma50: number | null;
    sma200: number | null;
    source: string;
  }[];
  /** Quantity held at the end of each London day: a step series, because holdings change discretely. */
  positionHistory: { date: string; quantity: number }[];
  events: { date: string; kind: 'filing' | 'journal'; label: string; url: string | null }[];
}

// ---------- /api/risk: "What would a bad month cost, and which holding drives it?" ----------

export interface RiskData {
  expectedShortfall: {
    /** "A bad month in the worst 5% of outcomes costs about £X." */
    gbp: number | null;
    confidence: number;
    horizonTradingDays: number;
    method: 'historical-simulation';
  };
  portfolioVolAnnualised: number | null;
  contributions: { instrumentId: number; ticker: string; weight: number; riskShare: number | null }[];
  correlation: {
    instruments: { id: number; ticker: string }[];
    /** Only pairs with at least 200 overlapping daily returns; fewer is noise and is not shown. */
    pairs: { i: number; j: number; rho: number; n: number }[];
  };
  drawdown: {
    current: number | null;
    max: number | null;
    /** Underwater series of the current holdings, held at today's weights. */
    series: { date: string; drawdown: number }[];
  };
  /** Stress scenarios arrive in Phase 4. */
  stress: { name: string; lossGbp: number }[];
}

// ---------- /api/allocation: "Where have I drifted from target?" ----------

export interface AllocationData {
  policy: { id: number; effectiveFrom: string; rebalanceBand: number } | null;
  byInstrument: {
    instrumentId: number;
    ticker: string;
    weight: number;
    target: number | null;
    drift: number | null;
    withinBand: boolean | null;
  }[];
  byTheme: { theme: string; weight: number; target: number | null }[];
}

// ---------- /api/journal: "What did I decide, and is a review due?" ----------

export interface JournalEntryView {
  id: number;
  entryDate: string;
  action: 'buy' | 'sell' | 'hold' | 'rejected';
  instrumentId: number | null;
  ticker: string | null;
  sizeGbp: number | null;
  price: number | null;
  thesis: string;
  mustBeTrue: string;
  wouldProveWrong: string;
  premortem: string | null;
  intrinsicValue: number | null;
  mosPct: number | null;
  checklistScore: number | null;
  emotionalState: number;
  holdingPeriod: string | null;
  review6m: string | null;
  review12m: string | null;
  outcome: string | null;
  thesisOrLuck: string | null;
  /** For a sale logged at emotional state 4 or 5: the date the seven-day cooling period ends. */
  coolingUntil: string | null;
}

export interface JournalData {
  entries: JournalEntryView[];
  reviewsDue: { entryId: number; ticker: string | null; due: string; which: '6m' | '12m' }[];
}
