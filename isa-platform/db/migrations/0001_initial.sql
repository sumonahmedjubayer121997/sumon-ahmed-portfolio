-- 0001_initial: the complete schema (guide Appendix B), with the corrections recorded in docs/DECISIONS.md D-014.
--
-- Raw tables are append-only: a correction is a new row, never an UPDATE of history.
-- Derived tables carry computed_at and code_version and may be dropped and rebuilt from raw data at any time.
--
-- Conventions:
--   * Money and rates are numeric, never float.
--   * Every share, weight, rate or limit is a decimal fraction: 0.12 means 12%. No column stores whole percents.
--   * Prices are stored in the currency they are quoted in, with the rate that converts them to pounds.
--     London prices quoted in pence use currency 'GBX' with fx_rate_to_gbp = 0.01.
--   * Timestamps are timestamptz (UTC). Dates are trading dates in the instrument's own market.

-- ============ reference ============

create table instruments (
  id                bigserial primary key,
  ticker            text not null unique,              -- AAPL
  broker_ticker     text unique,                       -- AAPL_US_EQ
  isin              text,
  name              text not null,
  currency          char(3) not null,                  -- quote currency: USD, GBP, GBX, EUR...
  exchange_calendar text,                              -- XNYS, XLON...: which trading calendar applies
  domicile          char(2),
  ocf               numeric(9,6) check (ocf >= 0 and ocf < 1),   -- funds only; fraction
  sector            text,
  theme             text,                              -- my own grouping
  is_core           boolean not null default false,
  created_at        timestamptz not null default now()
);

-- ============ raw: append-only ============

create table ingest_runs (
  id              bigserial primary key,
  kind            text not null check (kind in ('collect', 'backfill', 'compute', 'sample-seed')),
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  status          text not null default 'running' check (status in ('running', 'ok', 'failed')),
  rows_written    int,
  symbols_ok      int,
  symbols_failed  int,
  error           text,
  detail          jsonb,                               -- per-symbol failures and counts
  code_version    text
);
create index ingest_runs_started_idx on ingest_runs (started_at desc);

-- What a source actually sent, kept for the first months so a wrong number can be traced to its payload.
create table raw_payloads (
  id             bigserial primary key,
  ingest_run_id  bigint references ingest_runs(id),
  fetched_at     timestamptz not null default now(),
  source         text not null,                        -- trading212, frankfurter...
  endpoint       text not null,
  payload        jsonb not null
);
create index raw_payloads_fetched_idx on raw_payloads (fetched_at desc);

create table prices (
  instrument_id   bigint not null references instruments(id),
  trade_date      date not null,
  close_native    numeric(18,6) not null check (close_native > 0),
  currency        char(3) not null,
  fx_rate_to_gbp  numeric(18,8) not null check (fx_rate_to_gbp > 0),
  close_gbp       numeric(18,6) generated always as (close_native * fx_rate_to_gbp) stored,
  volume          bigint,
  source          text not null,                       -- which provider; 'sample' for synthetic development data
  fetched_at      timestamptz not null default now(),
  primary key (instrument_id, trade_date)               -- reruns conflict instead of duplicating
);

create table position_snapshots (
  id              bigserial primary key,
  captured_at     timestamptz not null,
  instrument_id   bigint not null references instruments(id),
  quantity        numeric(18,8) not null check (quantity >= 0),
  avg_price       numeric(18,6) not null check (avg_price >= 0),
  current_price   numeric(18,6) not null check (current_price >= 0),
  currency        char(3) not null,
  fx_rate_to_gbp  numeric(18,8) not null check (fx_rate_to_gbp > 0),
  value_gbp       numeric(18,4) generated always as (quantity * current_price * fx_rate_to_gbp) stored,
  source          text not null default 'trading212',
  unique (instrument_id, captured_at)
);
create index position_snapshots_captured_idx on position_snapshots (captured_at desc);

-- Requirement F1 collects cash as well as positions; the guide's schema had nowhere to put it.
create table cash_snapshots (
  captured_at   timestamptz primary key,
  currency      char(3) not null default 'GBP',
  free          numeric(18,2) not null,
  invested      numeric(18,2),
  total         numeric(18,2),
  source        text not null default 'trading212'
);

create table transactions (
  id              bigserial primary key,
  trade_date      date not null,
  action          text not null check (action in ('buy', 'sell', 'dividend', 'fee')),
  instrument_id   bigint references instruments(id),
  quantity        numeric(18,8),
  price           numeric(18,6),
  consideration   numeric(18,2),
  commission      numeric(12,2) default 0,
  spread_est      numeric(12,2) default 0,
  sdrt            numeric(12,2) default 0,
  ptm_levy        numeric(12,2) default 0,
  fx_cost         numeric(12,2) default 0,
  total_cost_gbp  numeric(18,2),
  broker_ref      text unique                          -- re-importing a statement is safe
);

create table subscriptions (
  id          bigserial primary key,
  paid_on     date not null,
  amount_gbp  numeric(12,2) not null check (amount_gbp > 0),
  tax_year    text not null check (tax_year ~ '^\d{4}/\d{2}$')   -- '2026/27'
);

create table filings (
  id             bigserial primary key,
  instrument_id  bigint not null references instruments(id),
  filed_at       timestamptz not null,
  form_type      text not null,                        -- NT 10-Q, 8-K, RNS...
  item           text,                                 -- 4.01, 4.02...
  url            text,
  summary        text,
  -- nulls not distinct: with a plain unique, two identical filings with no item would both be accepted.
  unique nulls not distinct (instrument_id, filed_at, form_type, item)
);

-- ============ policy: versioned data ============

create table policy_versions (
  id                         bigserial primary key,
  proposed_at                timestamptz not null default now(),
  effective_from             date not null,
  max_position_at_cost       numeric(7,6) not null check (max_position_at_cost > 0 and max_position_at_cost <= 1),
  max_position_after_growth  numeric(7,6) not null check (max_position_after_growth > 0 and max_position_after_growth <= 1),
  max_sector                 numeric(7,6) not null check (max_sector > 0 and max_sector <= 1),
  max_satellites_total       numeric(7,6) not null check (max_satellites_total >= 0 and max_satellites_total <= 1),
  max_satellite_count        int not null check (max_satellite_count >= 0),
  min_position_gbp           numeric(12,2) not null check (min_position_gbp >= 0),
  rebalance_band             numeric(7,6) not null check (rebalance_band > 0 and rebalance_band < 1),
  note                       text,
  -- A limit can only change after a 14-day wait: raising a cap to accommodate a breach becomes a
  -- fourteen-day decision instead of a thirty-second one.
  constraint cooling_period check (effective_from >= ((proposed_at at time zone 'UTC') + interval '14 days')::date)
);

create table targets (
  policy_version_id  bigint not null references policy_versions(id),
  instrument_id      bigint not null references instruments(id),
  target             numeric(7,6) not null check (target >= 0 and target <= 1),
  primary key (policy_version_id, instrument_id)
);

create table watchlist (
  instrument_id    bigint primary key references instruments(id),
  intrinsic_value  numeric(18,6),
  mos_target       numeric(7,6) check (mos_target >= 0 and mos_target < 1),
  max_buy_price    numeric(18,6) generated always as (intrinsic_value * (1 - mos_target)) stored,
  last_reviewed    date,
  thesis           text
);

create table journal (
  id                 bigserial primary key,
  entry_date         date not null,
  action             text not null check (action in ('buy', 'sell', 'hold', 'rejected')),
  instrument_id      bigint references instruments(id),
  size_gbp           numeric(18,2),
  price              numeric(18,6),
  thesis             text not null,
  must_be_true       text not null,
  would_prove_wrong  text not null,
  premortem          text,
  intrinsic_value    numeric(18,6),
  mos                numeric(7,6),
  checklist_score    int check (checklist_score between 0 and 20),
  emotional_state    int not null check (emotional_state between 1 and 5),
  holding_period     text,
  review_6m          date,
  review_12m         date,
  outcome            text,
  thesis_or_luck     text,
  created_at         timestamptz not null default now()
);

-- ============ derived: rebuildable ============

-- A null instrument_id means the whole portfolio. A primary key cannot contain a null, so uniqueness is
-- a unique constraint with nulls not distinct (Postgres 15+): one portfolio row per date.
create table metrics_daily (
  as_of_date              date not null,
  instrument_id           bigint references instruments(id),
  value_gbp               numeric(18,2),
  cost_gbp                numeric(18,2),
  weight                  numeric(9,6),
  weight_at_cost          numeric(9,6),
  target                  numeric(9,6),
  drift                   numeric(9,6),
  within_band             boolean,
  vol_annualised          numeric(9,6),
  drawdown                numeric(9,6) check (drawdown <= 0),
  risk_share              numeric(9,6),
  expected_shortfall_gbp  numeric(18,2),
  observations            int,                         -- daily returns behind vol and risk figures
  computed_at             timestamptz not null default now(),
  code_version            text not null,
  constraint metrics_daily_key unique nulls not distinct (as_of_date, instrument_id)
);
create index metrics_daily_as_of_idx on metrics_daily (as_of_date desc);

-- The policy verdict as of each computation: what the overview reads.
create table breaches_daily (
  as_of_date         date not null,
  rule               text not null,
  instrument_id      bigint references instruments(id),
  subject            text not null,
  limit_value        numeric(18,6) not null,
  actual_value       numeric(18,6) not null,
  message            text not null,
  policy_version_id  bigint not null references policy_versions(id),
  computed_at        timestamptz not null default now(),
  code_version       text not null,
  primary key (as_of_date, rule, subject)
);

-- The current holdings, held at today's weights, valued back through their price history: the series behind
-- the underwater chart and historical expected shortfall.
create table portfolio_index_daily (
  trade_date    date primary key,
  index_value   numeric(18,8) not null check (index_value > 0),
  drawdown      numeric(9,6) not null check (drawdown <= 0),
  computed_at   timestamptz not null default now(),
  code_version  text not null
);

-- One query for the whole correlation matrix, on log returns in pounds (the risk a sterling investor bears).
-- Pairs with fewer than 200 overlapping returns are left out: a correlation from forty observations is noise.
create materialized view correlation_250d as
with returns as (
  select instrument_id, trade_date,
         ln(close_gbp / lag(close_gbp) over (partition by instrument_id order by trade_date)) as r
  from prices
  where trade_date > current_date - interval '400 days'
)
select a.instrument_id as i, b.instrument_id as j,
       corr(a.r, b.r) as rho, count(*) as n
from returns a
join returns b on a.trade_date = b.trade_date
where a.instrument_id < b.instrument_id
  and a.r is not null and b.r is not null
group by 1, 2
having count(*) >= 200;
create unique index correlation_250d_ij on correlation_250d (i, j);

-- ============ operational ============

create table alerts (
  id               bigserial primary key,
  fired_at         timestamptz not null default now(),
  rule             text not null,
  breach_key       text,                               -- rule:instrument or rule:subject; notify once per breach
  instrument_id    bigint references instruments(id),
  severity         text not null check (severity in ('info', 'warn', 'critical')),
  message          text not null,
  acknowledged_at  timestamptz
);
create index alerts_unread_idx on alerts (fired_at desc) where acknowledged_at is null;
