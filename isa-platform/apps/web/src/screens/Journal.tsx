import {
  COOLING_DAYS,
  COOLING_EMOTIONAL_STATE,
  coolingUntil,
  journalEntryInput,
  londonDate,
  reconsiderInput,
  reviewInput,
  type JournalEntryInput,
  type JournalEntryView,
} from '@isa/domain';
import {
  Badge,
  Button,
  Callout,
  Card,
  Disclosure,
  EmptyState,
  ErrorState,
  RadioRow,
  SelectField,
  Section,
  Skeleton,
  StateView,
  TextArea,
  TextField,
} from '@isa/ui';
import { useCallback, useState } from 'react';
import { Link } from 'react-router';
import { useCreateJournalEntry, useJournal, useReconsider, useReview, useWatchlist } from '../api/queries';
import { num, pctIn, useForm } from '../forms/useForm';
import { fmtDate, fmtPct } from '../lib/format';
import { toState } from '../lib/state';
import { CardBoundary } from '../shell/CardBoundary';
import { ScreenHead } from '../shell/ScreenHead';

const ACTIONS = [
  { value: 'buy', label: 'Buy' },
  { value: 'sell', label: 'Sell' },
  { value: 'hold', label: 'Hold' },
  { value: 'rejected', label: 'Rejected' },
] as const;
const STATES = [1, 2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }));

/** "What did I decide, and is a review due?" The one screen that cannot be automated. */
export function Journal() {
  const query = useJournal();
  const data = query.data?.data;
  const byId = new Map(data?.entries.map((e) => [e.id, e]));
  return (
    <>
      <ScreenHead
        title="Journal"
        question={
          data
            ? data.reviewsDue.length || data.reconsiderDue.length
              ? `${data.reviewsDue.length + data.reconsiderDue.length} decision${data.reviewsDue.length + data.reconsiderDue.length === 1 ? ' needs' : 's need'} your attention.`
              : 'No reviews are due.'
            : 'What did I decide, and is a review due?'
        }
      />

      {data?.reconsiderDue.map((r) => (
        <CardBoundary key={`re-${r.entryId}`} label="Reconsider">
          <Card as="section" aria-label={`Reconsider the sale of ${r.ticker ?? 'an instrument'}`}>
            <Callout
              tone="warn"
              title={`The seven days are over: reconsider the sale of ${r.ticker ?? 'this instrument'}`}
            >
              You logged it in an agitated state. Answer the same questions again; your first answers are beside the
              form.
            </Callout>
            {byId.get(r.entryId) && <ReconsiderForm entry={byId.get(r.entryId)!} />}
          </Card>
        </CardBoundary>
      ))}

      {data?.reviewsDue.map((r) => (
        <CardBoundary key={`rv-${r.entryId}-${r.which}`} label="Review">
          <Card as="section" aria-label={`${r.which} review of ${r.ticker ?? 'a decision'}`}>
            <span className="micro">
              {r.which === '6m' ? '6-month' : '12-month'} review due {fmtDate(r.due)}
            </span>
            {byId.get(r.entryId) && <ReviewForm entry={byId.get(r.entryId)!} which={r.which} />}
          </Card>
        </CardBoundary>
      ))}

      <Section label="Record a decision">
        <CardBoundary label="New journal entry">
          <Card as="section" aria-label="New journal entry">
            <Disclosure summary="New entry">
              <EntryForm />
            </Disclosure>
          </Card>
        </CardBoundary>
      </Section>

      <Section label="Decisions">
        <CardBoundary label="Journal entries">
          <StateView
            state={toState(query, (d) => d.entries)}
            loading={() => (
              <Card>
                <Skeleton height="var(--s-8)" />
              </Card>
            )}
            empty={() => (
              <Card>
                <EmptyState title="No decisions recorded yet">
                  Record your first one above, including a hold or a rejected idea.
                </EmptyState>
              </Card>
            )}
            error={(m) => (
              <Card>
                <ErrorState message={m} />
              </Card>
            )}
          >
            {(entries) => (
              <div className="isa-stack">
                {entries.map((e) => (
                  <EntryCard key={e.id} entry={e} />
                ))}
              </div>
            )}
          </StateView>
        </CardBoundary>
      </Section>
    </>
  );
}

function EntryCard({ entry: e }: { entry: JournalEntryView }) {
  const today = londonDate(new Date());
  const cooling =
    e.coolingUntil && !e.reconsideredAt
      ? e.coolingUntil > today
        ? `Held until ${fmtDate(e.coolingUntil)}`
        : 'Reconsider now'
      : null;
  return (
    <Card as="article" aria-label={`${e.action} ${e.ticker ?? ''} on ${fmtDate(e.entryDate)}`}>
      <div className="isa-card__header">
        <span className="micro">
          {fmtDate(e.entryDate)} · emotional state {e.emotionalState}
        </span>
        <span>
          <Badge tone="accent">{ACTIONS.find((a) => a.value === e.action)?.label}</Badge>{' '}
          {cooling && <Badge tone="warn">{cooling}</Badge>}
        </span>
      </div>
      <p className="card-title">
        {e.ticker ? <Link to={`/holdings/${encodeURIComponent(e.ticker)}`}>{e.ticker}</Link> : 'Portfolio'}
        {e.sizeGbp != null && <span className="caption"> · £{e.sizeGbp.toLocaleString('en-GB')}</span>}
      </p>
      {e.reconsideration ? (
        <div className="isa-compare">
          <Answers
            title="First answers"
            thesis={e.thesis}
            mustBeTrue={e.mustBeTrue}
            wouldProveWrong={e.wouldProveWrong}
          />
          <Answers
            title={`A week later: ${e.reconsideration.decision === 'proceed' ? 'still proceed' : 'abandon'}`}
            thesis={e.reconsideration.thesis}
            mustBeTrue={e.reconsideration.mustBeTrue}
            wouldProveWrong={e.reconsideration.wouldProveWrong}
          />
        </div>
      ) : (
        <Answers thesis={e.thesis} mustBeTrue={e.mustBeTrue} wouldProveWrong={e.wouldProveWrong} />
      )}
      {e.outcome && <p className="caption measure">{e.outcome}</p>}
    </Card>
  );
}

function Answers({
  title,
  thesis,
  mustBeTrue,
  wouldProveWrong,
}: {
  title?: string;
  thesis: string;
  mustBeTrue: string;
  wouldProveWrong: string;
}) {
  return (
    <div>
      {title && <p className="micro">{title}</p>}
      <dl className="isa-answers">
        <dt className="caption">Thesis</dt>
        <dd className="body measure">{thesis}</dd>
        <dt className="caption">What must be true</dt>
        <dd className="body measure">{mustBeTrue}</dd>
        <dt className="caption">What would prove it wrong</dt>
        <dd className="body measure">{wouldProveWrong}</dd>
      </dl>
    </div>
  );
}

const emptyEntry = {
  entryDate: '',
  action: '',
  ticker: '',
  sizeGbp: '',
  price: '',
  thesis: '',
  mustBeTrue: '',
  wouldProveWrong: '',
  premortem: '',
  intrinsicValue: '',
  mos: '',
  checklistScore: '',
  emotionalState: '',
  holdingPeriod: '',
};
type EntryValues = typeof emptyEntry;

const parseEntry = (v: EntryValues): Record<string, unknown> => ({
  entryDate: v.entryDate,
  action: v.action || undefined,
  ticker: v.ticker || undefined,
  sizeGbp: num(v.sizeGbp),
  price: num(v.price),
  thesis: v.thesis,
  mustBeTrue: v.mustBeTrue,
  wouldProveWrong: v.wouldProveWrong,
  premortem: v.premortem,
  intrinsicValue: num(v.intrinsicValue),
  mos: pctIn(v.mos),
  checklistScore: num(v.checklistScore),
  emotionalState: num(v.emotionalState),
  holdingPeriod: v.holdingPeriod,
});

/** Explicit, two-step save: review what will be recorded, then record it. Nothing auto-saves. */
function EntryForm() {
  const create = useCreateJournalEntry();
  const instruments = useWatchlist();
  const all = [...(instruments.data?.data.items ?? []), ...(instruments.data?.data.candidates ?? [])]
    .map((i) => i.ticker)
    .sort();
  const form = useForm(
    { ...emptyEntry, entryDate: londonDate(new Date()) },
    journalEntryInput,
    useCallback(parseEntry, []),
  );
  const [review, setReview] = useState<JournalEntryInput | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const willCool = form.values.action === 'sell' && Number(form.values.emotionalState) >= COOLING_EMOTIONAL_STATE;
  const until =
    willCool && form.values.entryDate
      ? coolingUntil({ action: 'sell', emotionalState: 5, entryDate: form.values.entryDate })
      : null;

  if (review) {
    return (
      <div className="isa-form">
        <p className="card-title">This will be recorded</p>
        <dl className="isa-kv">
          <dt>Date</dt>
          <dd>{fmtDate(review.entryDate)}</dd>
          <dt>Decision</dt>
          <dd>
            {ACTIONS.find((a) => a.value === review.action)?.label} {review.ticker ?? ''}
          </dd>
          <dt>Emotional state</dt>
          <dd>{review.emotionalState} of 5</dd>
          {review.mos !== undefined && (
            <>
              <dt>Margin of safety</dt>
              <dd>{fmtPct(review.mos)}</dd>
            </>
          )}
        </dl>
        {until && (
          <Callout tone="warn" title={`This sale will be held for ${COOLING_DAYS} days`}>
            On {fmtDate(until)} you will be asked the same questions again, with these answers beside them. Nothing
            stops the sale; the record shows it was decided in an agitated state.
          </Callout>
        )}
        {create.error && <ErrorState message={create.error.message} />}
        <div className="isa-form__actions">
          <Button
            variant="primary"
            disabled={create.isPending}
            onClick={() =>
              create.mutate(review, {
                onSuccess: () => {
                  setSaved(`Recorded ${review.action} ${review.ticker ?? ''} on ${fmtDate(review.entryDate)}.`);
                  setReview(null);
                  form.reset();
                },
              })
            }
          >
            Record decision
          </Button>
          <Button onClick={() => setReview(null)}>Edit</Button>
        </div>
      </div>
    );
  }

  return (
    <form
      className="isa-form"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(null);
        const value = form.validate();
        if (value) setReview(value);
      }}
    >
      {saved && <Callout title={saved} live />}
      <div className="isa-form__row">
        <TextField label="Date" type="date" {...form.field('entryDate')} />
        <SelectField label="Instrument" hint="Required for a buy or a sale" {...form.field('ticker')}>
          <option value="">None (a portfolio decision)</option>
          {all.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </SelectField>
      </div>
      <RadioRow
        label="Decision"
        name="action"
        options={ACTIONS}
        value={form.values.action as (typeof ACTIONS)[number]['value'] | ''}
        onChange={(v) => form.set('action', v)}
        error={form.touched.action || form.touched.ticker ? form.errors.action : undefined}
      />
      <div className="isa-form__row">
        <TextField label="Size (£)" inputMode="decimal" {...form.field('sizeGbp')} />
        <TextField label="Price" inputMode="decimal" {...form.field('price')} />
      </div>
      <TextArea label="Thesis" hint="In three sentences" {...form.field('thesis')} />
      <TextArea label="What must be true" {...form.field('mustBeTrue')} />
      <TextArea label="What would prove you wrong" {...form.field('wouldProveWrong')} />
      <TextArea label="Pre-mortem" hint="It is a year later and this went badly. Why?" {...form.field('premortem')} />
      <div className="isa-form__row">
        <TextField label="Intrinsic value" inputMode="decimal" {...form.field('intrinsicValue')} />
        <TextField label="Margin of safety (%)" inputMode="decimal" {...form.field('mos')} />
        <TextField label="Checklist score (0 to 20)" inputMode="numeric" {...form.field('checklistScore')} />
        <TextField label="Expected holding period" {...form.field('holdingPeriod')} />
      </div>
      <RadioRow
        label="Emotional state"
        hint="1 is calm, 5 is agitated"
        name="emotionalState"
        options={STATES}
        value={form.values.emotionalState}
        onChange={(v) => {
          form.set('emotionalState', v);
        }}
        error={form.touched.emotionalState ? form.errors.emotionalState : undefined}
      />
      {until && (
        <Callout
          tone="warn"
          title={`A sale at state ${form.values.emotionalState} is held for ${COOLING_DAYS} days`}
          live
        >
          You will be asked these questions again on {fmtDate(until)}.
        </Callout>
      )}
      <div className="isa-form__actions">
        <Button variant="primary" type="submit">
          Review entry
        </Button>
      </div>
    </form>
  );
}

function ReconsiderForm({ entry }: { entry: JournalEntryView }) {
  const mutate = useReconsider(entry.id);
  const form = useForm(
    { thesis: '', mustBeTrue: '', wouldProveWrong: '', decision: '' },
    reconsiderInput,
    useCallback((v: Record<string, string>) => ({ ...v, decision: v.decision || undefined }), []),
  );
  return (
    <div className="isa-compare">
      <Answers
        title={`Your answers on ${fmtDate(entry.entryDate)}`}
        thesis={entry.thesis}
        mustBeTrue={entry.mustBeTrue}
        wouldProveWrong={entry.wouldProveWrong}
      />
      <form
        className="isa-form"
        onSubmit={(e) => {
          e.preventDefault();
          const value = form.validate();
          if (value) mutate.mutate(value);
        }}
      >
        <TextArea label="Thesis, today" {...form.field('thesis')} />
        <TextArea label="What must be true, today" {...form.field('mustBeTrue')} />
        <TextArea label="What would prove you wrong, today" {...form.field('wouldProveWrong')} />
        <RadioRow
          label="Decision"
          name={`decision-${entry.id}`}
          options={[
            { value: 'proceed', label: 'Still sell' },
            { value: 'abandon', label: 'Do not sell' },
          ]}
          value={form.values.decision as 'proceed' | 'abandon' | ''}
          onChange={(v) => form.set('decision', v)}
          error={form.touched.decision ? form.errors.decision : undefined}
        />
        {mutate.error && <ErrorState message={mutate.error.message} />}
        <div className="isa-form__actions">
          <Button variant="primary" type="submit" disabled={mutate.isPending}>
            Save second answers
          </Button>
        </div>
      </form>
    </div>
  );
}

function ReviewForm({ entry, which }: { entry: JournalEntryView; which: '6m' | '12m' }) {
  const mutate = useReview(entry.id);
  const form = useForm(
    { outcome: '', thesisOrLuck: '' },
    reviewInput,
    useCallback(
      (v: Record<string, string>) => ({ which, outcome: v.outcome, thesisOrLuck: v.thesisOrLuck || undefined }),
      [which],
    ),
  );
  return (
    <div className="isa-compare">
      <Answers
        title={`${ACTIONS.find((a) => a.value === entry.action)?.label} ${entry.ticker ?? ''}, ${fmtDate(entry.entryDate)}`}
        thesis={entry.thesis}
        mustBeTrue={entry.mustBeTrue}
        wouldProveWrong={entry.wouldProveWrong}
      />
      <form
        className="isa-form"
        onSubmit={(e) => {
          e.preventDefault();
          const value = form.validate();
          if (value) mutate.mutate(value);
        }}
      >
        <TextArea label="What happened" {...form.field('outcome')} />
        <RadioRow
          label="Was the outcome down to the thesis or to luck?"
          name={`tol-${entry.id}-${which}`}
          options={[
            { value: 'thesis', label: 'Thesis' },
            { value: 'luck', label: 'Luck' },
            { value: 'unclear', label: 'Unclear' },
          ]}
          value={form.values.thesisOrLuck as 'thesis' | 'luck' | 'unclear' | ''}
          onChange={(v) => form.set('thesisOrLuck', v)}
          error={form.touched.thesisOrLuck ? form.errors.thesisOrLuck : undefined}
        />
        {mutate.error && <ErrorState message={mutate.error.message} />}
        <div className="isa-form__actions">
          <Button variant="primary" type="submit" disabled={mutate.isPending}>
            Record review
          </Button>
        </div>
      </form>
    </div>
  );
}
