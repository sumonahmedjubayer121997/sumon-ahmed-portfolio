-- Rollback for 0003: removes the NaN constraints, the outbox column and the two tables (their data is lost).
alter table breaches_daily
  drop constraint if exists breaches_daily_limit_value_not_nan,
  drop constraint if exists breaches_daily_actual_value_not_nan;
alter table cash_snapshots
  drop constraint if exists cash_snapshots_free_not_nan,
  drop constraint if exists cash_snapshots_invested_not_nan,
  drop constraint if exists cash_snapshots_total_not_nan;
alter table instruments
  drop constraint if exists instruments_ocf_not_nan;
alter table journal
  drop constraint if exists journal_size_gbp_not_nan,
  drop constraint if exists journal_price_not_nan,
  drop constraint if exists journal_intrinsic_value_not_nan,
  drop constraint if exists journal_mos_not_nan;
alter table metrics_daily
  drop constraint if exists metrics_daily_value_gbp_not_nan,
  drop constraint if exists metrics_daily_cost_gbp_not_nan,
  drop constraint if exists metrics_daily_weight_not_nan,
  drop constraint if exists metrics_daily_weight_at_cost_not_nan,
  drop constraint if exists metrics_daily_target_not_nan,
  drop constraint if exists metrics_daily_drift_not_nan,
  drop constraint if exists metrics_daily_vol_annualised_not_nan,
  drop constraint if exists metrics_daily_drawdown_not_nan,
  drop constraint if exists metrics_daily_risk_share_not_nan,
  drop constraint if exists metrics_daily_expected_shortfall_gbp_not_nan;
alter table policy_versions
  drop constraint if exists policy_versions_max_position_at_cost_not_nan,
  drop constraint if exists policy_versions_max_position_after_growth_not_nan,
  drop constraint if exists policy_versions_max_sector_not_nan,
  drop constraint if exists policy_versions_max_satellites_total_not_nan,
  drop constraint if exists policy_versions_min_position_gbp_not_nan,
  drop constraint if exists policy_versions_rebalance_band_not_nan;
alter table portfolio_index_daily
  drop constraint if exists portfolio_index_daily_index_value_not_nan,
  drop constraint if exists portfolio_index_daily_drawdown_not_nan;
alter table position_snapshots
  drop constraint if exists position_snapshots_quantity_not_nan,
  drop constraint if exists position_snapshots_avg_price_not_nan,
  drop constraint if exists position_snapshots_current_price_not_nan,
  drop constraint if exists position_snapshots_fx_rate_to_gbp_not_nan;
alter table prices
  drop constraint if exists prices_close_native_not_nan,
  drop constraint if exists prices_fx_rate_to_gbp_not_nan;
alter table subscriptions
  drop constraint if exists subscriptions_amount_gbp_not_nan;
alter table targets
  drop constraint if exists targets_target_not_nan;
alter table transactions
  drop constraint if exists transactions_quantity_not_nan,
  drop constraint if exists transactions_price_not_nan,
  drop constraint if exists transactions_consideration_not_nan,
  drop constraint if exists transactions_commission_not_nan,
  drop constraint if exists transactions_spread_est_not_nan,
  drop constraint if exists transactions_sdrt_not_nan,
  drop constraint if exists transactions_ptm_levy_not_nan,
  drop constraint if exists transactions_fx_cost_not_nan,
  drop constraint if exists transactions_total_cost_gbp_not_nan;
alter table watchlist
  drop constraint if exists watchlist_intrinsic_value_not_nan,
  drop constraint if exists watchlist_mos_target_not_nan;

drop table if exists screen_views;
drop table if exists sign_in_attempts;
drop index if exists alerts_outbox_idx;
alter table alerts drop column if exists notified_at;
