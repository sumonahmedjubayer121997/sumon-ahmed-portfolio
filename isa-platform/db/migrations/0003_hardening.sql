-- 0003_hardening: Phase 5 (guide chapters 30 and 32). Expand only: nothing is dropped or renamed, so rolling the
-- application back to the previous deployment is always safe against this schema.
--
-- 1. No numeric column may hold NaN. Postgres's numeric type accepts 'NaN' and orders it above every number, so
--    `check (close_native > 0)` let a NaN price through, and close_gbp became NaN with it (found in step 45).
--    The collector already refuses NaN; the database now refuses it too, whoever writes.
-- 2. alerts.notified_at: the alerts table becomes the notification outbox. A row is sent once, then stamped.
-- 3. sign_in_attempts: failed sign-ins per client, so repeated guessing is slowed (the deployment is public).
-- 4. screen_views: how often each screen is opened, per day. The only telemetry in the product, for the owner,
--    stored here and never sent anywhere (guide chapter 32).

alter table breaches_daily
  add constraint breaches_daily_limit_value_not_nan check (limit_value <> 'NaN'),
  add constraint breaches_daily_actual_value_not_nan check (actual_value <> 'NaN');
alter table cash_snapshots
  add constraint cash_snapshots_free_not_nan check (free <> 'NaN'),
  add constraint cash_snapshots_invested_not_nan check (invested <> 'NaN'),
  add constraint cash_snapshots_total_not_nan check (total <> 'NaN');
alter table instruments
  add constraint instruments_ocf_not_nan check (ocf <> 'NaN');
alter table journal
  add constraint journal_size_gbp_not_nan check (size_gbp <> 'NaN'),
  add constraint journal_price_not_nan check (price <> 'NaN'),
  add constraint journal_intrinsic_value_not_nan check (intrinsic_value <> 'NaN'),
  add constraint journal_mos_not_nan check (mos <> 'NaN');
alter table metrics_daily
  add constraint metrics_daily_value_gbp_not_nan check (value_gbp <> 'NaN'),
  add constraint metrics_daily_cost_gbp_not_nan check (cost_gbp <> 'NaN'),
  add constraint metrics_daily_weight_not_nan check (weight <> 'NaN'),
  add constraint metrics_daily_weight_at_cost_not_nan check (weight_at_cost <> 'NaN'),
  add constraint metrics_daily_target_not_nan check (target <> 'NaN'),
  add constraint metrics_daily_drift_not_nan check (drift <> 'NaN'),
  add constraint metrics_daily_vol_annualised_not_nan check (vol_annualised <> 'NaN'),
  add constraint metrics_daily_drawdown_not_nan check (drawdown <> 'NaN'),
  add constraint metrics_daily_risk_share_not_nan check (risk_share <> 'NaN'),
  add constraint metrics_daily_expected_shortfall_gbp_not_nan check (expected_shortfall_gbp <> 'NaN');
alter table policy_versions
  add constraint policy_versions_max_position_at_cost_not_nan check (max_position_at_cost <> 'NaN'),
  add constraint policy_versions_max_position_after_growth_not_nan check (max_position_after_growth <> 'NaN'),
  add constraint policy_versions_max_sector_not_nan check (max_sector <> 'NaN'),
  add constraint policy_versions_max_satellites_total_not_nan check (max_satellites_total <> 'NaN'),
  add constraint policy_versions_min_position_gbp_not_nan check (min_position_gbp <> 'NaN'),
  add constraint policy_versions_rebalance_band_not_nan check (rebalance_band <> 'NaN');
alter table portfolio_index_daily
  add constraint portfolio_index_daily_index_value_not_nan check (index_value <> 'NaN'),
  add constraint portfolio_index_daily_drawdown_not_nan check (drawdown <> 'NaN');
alter table position_snapshots
  add constraint position_snapshots_quantity_not_nan check (quantity <> 'NaN'),
  add constraint position_snapshots_avg_price_not_nan check (avg_price <> 'NaN'),
  add constraint position_snapshots_current_price_not_nan check (current_price <> 'NaN'),
  add constraint position_snapshots_fx_rate_to_gbp_not_nan check (fx_rate_to_gbp <> 'NaN');
alter table prices
  add constraint prices_close_native_not_nan check (close_native <> 'NaN'),
  add constraint prices_fx_rate_to_gbp_not_nan check (fx_rate_to_gbp <> 'NaN');
alter table subscriptions
  add constraint subscriptions_amount_gbp_not_nan check (amount_gbp <> 'NaN');
alter table targets
  add constraint targets_target_not_nan check (target <> 'NaN');
alter table transactions
  add constraint transactions_quantity_not_nan check (quantity <> 'NaN'),
  add constraint transactions_price_not_nan check (price <> 'NaN'),
  add constraint transactions_consideration_not_nan check (consideration <> 'NaN'),
  add constraint transactions_commission_not_nan check (commission <> 'NaN'),
  add constraint transactions_spread_est_not_nan check (spread_est <> 'NaN'),
  add constraint transactions_sdrt_not_nan check (sdrt <> 'NaN'),
  add constraint transactions_ptm_levy_not_nan check (ptm_levy <> 'NaN'),
  add constraint transactions_fx_cost_not_nan check (fx_cost <> 'NaN'),
  add constraint transactions_total_cost_gbp_not_nan check (total_cost_gbp <> 'NaN');
alter table watchlist
  add constraint watchlist_intrinsic_value_not_nan check (intrinsic_value <> 'NaN'),
  add constraint watchlist_mos_target_not_nan check (mos_target <> 'NaN');

alter table alerts add column notified_at timestamptz;
-- What the notifier reads: alerts not yet sent, oldest first.
create index alerts_outbox_idx on alerts (fired_at) where notified_at is null;

create table sign_in_attempts (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  client     text not null,                          -- the caller's address as the platform reports it
  ok         boolean not null
);
create index sign_in_attempts_client_idx on sign_in_attempts (client, at desc);

create table screen_views (
  day        date not null,
  screen     text not null,
  views      int not null default 0 check (views >= 0),
  primary key (day, screen)
);
