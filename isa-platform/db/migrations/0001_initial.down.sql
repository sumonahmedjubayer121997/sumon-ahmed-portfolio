-- Rollback for 0001_initial: drops every table. All collected data is lost; restore from a backup instead
-- of running this against production.
drop table if exists alerts;
drop materialized view if exists correlation_250d;
drop table if exists portfolio_index_daily;
drop table if exists breaches_daily;
drop table if exists metrics_daily;
drop table if exists journal;
drop table if exists watchlist;
drop table if exists targets;
drop table if exists policy_versions;
drop table if exists filings;
drop table if exists subscriptions;
drop table if exists transactions;
drop table if exists cash_snapshots;
drop table if exists position_snapshots;
drop table if exists prices;
drop table if exists raw_payloads;
drop table if exists ingest_runs;
drop table if exists instruments;
