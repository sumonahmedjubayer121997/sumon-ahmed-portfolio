import {
  breachKey,
  earliestEffectiveDate,
  evaluatePolicy,
  type Breach,
  formatGbp,
  gbp,
  pct,
  policyInput,
  type AllocationData,
  type HoldingRow,
  type PolicyInput,
} from '@isa/domain';
import {
  Button,
  Callout,
  Card,
  EmptyState,
  ErrorState,
  RadioRow,
  Section,
  Skeleton,
  TextArea,
  TextField,
} from '@isa/ui';
import { useCallback, useMemo, useState } from 'react';
import { useAllocation, useHoldings, useProposePolicy, useSignOut, useUsage } from '../api/queries';
import { num, pctIn, pctOut, useForm } from '../forms/useForm';
import { fmtDate, fmtPct } from '../lib/format';
import { useTheme, type ThemeMode } from '../lib/theme';
import { CardBoundary } from '../shell/CardBoundary';
import { ScreenHead } from '../shell/ScreenHead';

export function Settings() {
  const [theme, setTheme] = useTheme();
  const signOut = useSignOut();
  return (
    <>
      <ScreenHead title="Settings" question="The policy every verdict is measured against, and how this looks." />
      <Section label="Investment policy">
        <CardBoundary label="Policy">
          <PolicyCard />
        </CardBoundary>
      </Section>
      <Section label="Appearance">
        <Card as="section" aria-label="Appearance">
          <RadioRow
            label="Theme"
            name="theme"
            options={[
              { value: 'system', label: 'Follow the system' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={theme}
            onChange={(v: ThemeMode) => setTheme(v)}
          />
        </Card>
      </Section>
      <Section label="How you use this">
        <CardBoundary label="Usage">
          <UsageCard />
        </CardBoundary>
      </Section>
      <Section label="Session">
        <Card as="section" aria-label="Session">
          <div className="isa-form__actions">
            <Button onClick={() => signOut.mutate()} disabled={signOut.isPending}>
              Sign out
            </Button>
          </div>
        </Card>
      </Section>
    </>
  );
}

const LIMITS = [
  { key: 'maxPositionAtCost', label: 'Max position at cost (%)', hint: 'Satellites only' },
  { key: 'maxPositionAfterGrowth', label: 'Max position after growth (%)', hint: 'Satellites only' },
  { key: 'maxSector', label: 'Max sector (%)', hint: 'Satellites only' },
  { key: 'maxSatellitesTotal', label: 'Max satellites in total (%)' },
  { key: 'rebalanceBand', label: 'Rebalancing band (± percentage points)' },
] as const;

/**
 * The consequence, before committing (guide chapter 19): which holdings would be in breach the moment this policy
 * applied, separating breaches this change creates from ones that already exist.
 */
export function PolicyPreview({ breaches, existing }: { breaches: Breach[]; existing: Set<string> }) {
  if (breaches.length === 0)
    return <Callout title="Under this policy, every holding would be within its limits" live />;
  const created = breaches.filter((b) => !existing.has(breachKey(b)));
  const title = created.length
    ? `This change would create ${created.length} new breach${created.length === 1 ? '' : 'es'}`
    : `No new breaches; ${breaches.length} existing breach${breaches.length === 1 ? '' : 'es'} would remain`;
  return (
    <Callout tone={created.length ? 'warn' : 'info'} title={title} live>
      <ul className="isa-list">
        {breaches.map((b) => (
          <li key={breachKey(b)}>
            {existing.has(breachKey(b)) ? 'Already: ' : 'New: '}
            {b.message}
          </li>
        ))}
      </ul>
    </Callout>
  );
}

function PolicyCard() {
  const allocation = useAllocation();
  const holdings = useHoldings();
  if (allocation.isPending || holdings.isPending) {
    return (
      <Card>
        <Skeleton height="var(--s-8)" />
      </Card>
    );
  }
  if (allocation.isError || holdings.isError) {
    return (
      <Card>
        <ErrorState message={(allocation.error ?? holdings.error)!.message} />
      </Card>
    );
  }
  return <PolicyForm allocation={allocation.data.data} holdings={holdings.data.data.holdings} />;
}

type Values = Record<string, string>;

function initialValues(a: AllocationData, holdings: HoldingRow[]): Values {
  const p = a.policy;
  const today = new Date().toISOString().slice(0, 10);
  const v: Values = {
    effectiveFrom: earliestEffectiveDate(today),
    maxSatelliteCount: p ? String(p.limits.maxSatelliteCount) : '',
    minPositionGbp: p ? String(p.limits.minPositionGbp) : '',
    note: '',
  };
  for (const l of LIMITS) v[l.key] = p ? pctOut(p.limits[l.key]) : '';
  for (const h of holdings)
    v[`target:${h.ticker}`] = pctOut(p?.targets.find((t) => t.ticker === h.ticker)?.target ?? h.target ?? null);
  return v;
}

function toInput(v: Values, tickers: string[]) {
  return {
    effectiveFrom: v.effectiveFrom,
    maxPositionAtCost: pctIn(v.maxPositionAtCost ?? ''),
    maxPositionAfterGrowth: pctIn(v.maxPositionAfterGrowth ?? ''),
    maxSector: pctIn(v.maxSector ?? ''),
    maxSatellitesTotal: pctIn(v.maxSatellitesTotal ?? ''),
    maxSatelliteCount: num(v.maxSatelliteCount ?? ''),
    minPositionGbp: num(v.minPositionGbp ?? ''),
    rebalanceBand: pctIn(v.rebalanceBand ?? ''),
    note: v.note,
    targets: tickers
      .filter((t) => (v[`target:${t}`] ?? '') !== '')
      .map((t) => ({ ticker: t, target: pctIn(v[`target:${t}`]!) })),
  };
}

/**
 * Proposing a change, never editing in place: the new version cannot take effect for fourteen days. The form
 * shows the consequence before committing (which holdings would breach under the draft), then a summary of every
 * change, then an explicit proposal. Nothing auto-saves.
 */
function PolicyForm({ allocation, holdings }: { allocation: AllocationData; holdings: HoldingRow[] }) {
  const propose = useProposePolicy();
  const tickers = holdings.map((h) => h.ticker);
  const initial = useMemo(() => initialValues(allocation, holdings), [allocation, holdings]);
  const parse = useCallback((v: Values) => toInput(v, tickers), [tickers]);
  const form = useForm(initial, policyInput, parse);
  const [review, setReview] = useState<PolicyInput | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const earliest = earliestEffectiveDate(new Date().toISOString().slice(0, 10));
  const targetSum = tickers.reduce((s, t) => s + (pctIn(form.values[`target:${t}`] ?? '') ?? 0), 0);

  // Breaches under the current policy, so the preview can say which ones this change would create.
  const existing = useMemo(() => {
    const p = allocation.policy;
    if (!p) return new Set<string>();
    const targets = new Map(p.targets.map((t) => [t.ticker, t.target]));
    return new Set(
      evaluatePolicy(
        holdings.map((h) => ({
          instrumentId: h.instrumentId,
          ticker: h.ticker,
          valueGbp: gbp(h.valueGbp),
          weight: pct(h.weight ?? 0),
          weightAtCost: pct(h.weightAtCost ?? 0),
          sector: h.sector,
          isCore: h.isCore,
          target: targets.size ? pct(targets.get(h.ticker) ?? 0) : null,
        })),
        {
          maxPositionAtCost: pct(p.limits.maxPositionAtCost),
          maxPositionAfterGrowth: pct(p.limits.maxPositionAfterGrowth),
          maxSector: pct(p.limits.maxSector),
          maxSatellitesTotal: pct(p.limits.maxSatellitesTotal),
          maxSatelliteCount: p.limits.maxSatelliteCount,
          minPositionGbp: gbp(p.limits.minPositionGbp),
          rebalanceBand: pct(p.limits.rebalanceBand),
        },
      ).map((b) => breachKey(b)),
    );
  }, [allocation, holdings]);

  const breaches = useMemo(() => {
    const d = toInput(form.values, tickers);
    if (
      [
        d.maxPositionAtCost,
        d.maxPositionAfterGrowth,
        d.maxSector,
        d.maxSatellitesTotal,
        d.rebalanceBand,
        d.minPositionGbp,
        d.maxSatelliteCount,
      ].some((x) => x === undefined || Number.isNaN(x))
    )
      return null;
    const targets = new Map(d.targets.map((t) => [t.ticker, t.target]));
    return evaluatePolicy(
      holdings.map((h) => ({
        instrumentId: h.instrumentId,
        ticker: h.ticker,
        valueGbp: gbp(h.valueGbp),
        weight: pct(h.weight ?? 0),
        weightAtCost: pct(h.weightAtCost ?? 0),
        sector: h.sector,
        isCore: h.isCore,
        target: targets.size ? pct(targets.get(h.ticker) ?? 0) : null,
      })),
      {
        maxPositionAtCost: pct(d.maxPositionAtCost!),
        maxPositionAfterGrowth: pct(d.maxPositionAfterGrowth!),
        maxSector: pct(d.maxSector!),
        maxSatellitesTotal: pct(d.maxSatellitesTotal!),
        maxSatelliteCount: d.maxSatelliteCount!,
        minPositionGbp: gbp(d.minPositionGbp!),
        rebalanceBand: pct(d.rebalanceBand!),
      },
    );
  }, [form.values, holdings]); // eslint-disable-line react-hooks/exhaustive-deps

  if (review) {
    const old = allocation.policy;
    const changes = old
      ? [
          ...LIMITS.filter((l) => Math.abs(old.limits[l.key] - review[l.key]) > 1e-9).map(
            (l) => `${l.label.replace(/ \(.*\)/, '')}: ${fmtPct(old.limits[l.key])} → ${fmtPct(review[l.key])}`,
          ),
          ...(old.limits.maxSatelliteCount !== review.maxSatelliteCount
            ? [`Max satellite count: ${old.limits.maxSatelliteCount} → ${review.maxSatelliteCount}`]
            : []),
          ...(old.limits.minPositionGbp !== review.minPositionGbp
            ? [`Minimum position: ${formatGbp(old.limits.minPositionGbp)} → ${formatGbp(review.minPositionGbp)}`]
            : []),
          ...review.targets
            .filter((t) => Math.abs((old.targets.find((o) => o.ticker === t.ticker)?.target ?? 0) - t.target) > 1e-9)
            .map(
              (t) =>
                `Target for ${t.ticker}: ${fmtPct(old.targets.find((o) => o.ticker === t.ticker)?.target ?? 0)} → ${fmtPct(t.target)}`,
            ),
        ]
      : ['A first policy: every limit and target is new.'];
    return (
      <Card as="section" aria-label="Review the policy change">
        <p className="card-title">This change will be proposed</p>
        {changes.length ? (
          <ul className="isa-list">
            {changes.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        ) : (
          <EmptyState title="Nothing has changed from the current policy" />
        )}
        <p className="caption">
          It takes effect on {fmtDate(review.effectiveFrom)}. Until then the current policy applies.
        </p>
        {propose.error && <ErrorState message={propose.error.message} />}
        <div className="isa-form__actions">
          <Button
            variant="primary"
            disabled={propose.isPending || changes.length === 0}
            onClick={() =>
              propose.mutate(review, {
                onSuccess: (r) => (
                  setDone(`Proposed. It takes effect on ${fmtDate(r.data.effectiveFrom)}.`),
                  setReview(null)
                ),
              })
            }
          >
            Propose change
          </Button>
          <Button onClick={() => setReview(null)}>Edit</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card as="section" aria-label="Policy">
      {allocation.policy ? (
        <p className="caption">
          In force since {fmtDate(allocation.policy.effectiveFrom)}. A change can take effect on {fmtDate(earliest)} at
          the earliest: limits cannot be raised to fit a breach on the day it happens.
        </p>
      ) : (
        <Callout title="No policy yet">
          Write your limits below. They take effect after the fourteen-day cooling period.
        </Callout>
      )}
      {allocation.pending.map((v) => (
        <Callout key={v.id} title={`A proposed change takes effect on ${fmtDate(v.effectiveFrom)}`} />
      ))}
      {done && <Callout title={done} live />}
      <form
        className="isa-form"
        onSubmit={(e) => {
          e.preventDefault();
          setDone(null);
          const value = form.validate();
          if (value) setReview(value);
        }}
      >
        <div className="isa-form__row">
          {LIMITS.map((l) => (
            <TextField
              key={l.key}
              label={l.label}
              hint={'hint' in l ? l.hint : undefined}
              inputMode="decimal"
              {...form.field(l.key)}
            />
          ))}
          <TextField label="Max satellite count" inputMode="numeric" {...form.field('maxSatelliteCount')} />
          <TextField label="Minimum position (£)" inputMode="decimal" {...form.field('minPositionGbp')} />
          <TextField label="Takes effect on" type="date" min={earliest} {...form.field('effectiveFrom')} />
        </div>
        {tickers.length > 0 && (
          <fieldset className="isa-field">
            <legend className="isa-field__label">Targets (%)</legend>
            <span
              className={`isa-field__hint${Math.abs(targetSum - 1) > 0.0001 && targetSum > 0 ? ' isa-field__error' : ''}`}
            >
              Total {fmtPct(targetSum)}; targets must add up to 100%.
            </span>
            <div className="isa-form__row">
              {tickers.map((t) => (
                <TextField key={t} label={t} inputMode="decimal" {...form.field(`target:${t}`)} />
              ))}
            </div>
            {form.touched.targets && form.errors.targets && (
              <span className="isa-field__error">{form.errors.targets}</span>
            )}
          </fieldset>
        )}
        <TextArea label="Why this change" {...form.field('note')} />
        {breaches && <PolicyPreview breaches={breaches} existing={existing} />}
        <div className="isa-form__actions">
          <Button variant="primary" type="submit">
            Review change
          </Button>
        </div>
      </form>
    </Card>
  );
}

const RULE_NAMES: Record<string, string> = {
  position_cap_cost: 'Position over its cap at cost',
  position_cap_growth: 'Position over its cap after growth',
  sector_cap: 'Sector over its cap',
  satellites_total: 'Satellites over their total',
  satellite_count: 'Too many satellites',
  min_position: 'Position under the minimum',
  drift_band: 'Drift outside the band',
  collection_failing: 'Collection failing',
  data_stale: 'Data out of date',
  integrity: 'Integrity check',
};

/**
 * Which screens earned their place, and which alert rules ever fired (guide chapter 32). Counted in your own
 * database and shown only here. After three months, expect a screen nobody opens; a rule that never fired is
 * either well chosen or broken, and worth finding out which.
 */
function UsageCard() {
  const query = useUsage();
  if (query.isPending) return <Skeleton height="var(--s-9)" />;
  if (query.isError) return <ErrorState message={query.error.message} />;
  const { screens, alerts, sinceDays } = query.data.data;
  return (
    <Card as="section" aria-label="Usage">
      <div className="isa-grid">
        <table className="isa-table">
          <caption className="micro isa-table__caption">Screens opened, last {sinceDays} days</caption>
          <thead>
            <tr>
              <th scope="col">Screen</th>
              <th scope="col" className="is-num">
                Opened
              </th>
            </tr>
          </thead>
          <tbody>
            {screens.map((s) => (
              <tr key={s.screen}>
                <td>{s.screen}</td>
                <td className="is-num">{s.views === 0 ? 'never' : s.views}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="isa-table">
          <caption className="micro isa-table__caption">Alerts by rule, since the start</caption>
          <thead>
            <tr>
              <th scope="col">Rule</th>
              <th scope="col" className="is-num">
                Fired
              </th>
            </tr>
          </thead>
          <tbody>
            {alerts.map((a) => (
              <tr key={a.rule}>
                <td>{RULE_NAMES[a.rule] ?? a.rule}</td>
                <td className="is-num">{a.fired === 0 ? 'never' : a.fired}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
