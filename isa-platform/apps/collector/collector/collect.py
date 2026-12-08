"""The scheduled job: positions, cash and recent closing prices. Safe to rerun, loud when it fails.

    python -m collector.collect

Counting: symbols_ok and symbols_failed count instrument-steps (a snapshot of X, the prices of X), so a run
with one price failure out of five reads 9 ok, 1 failed. Any failure marks the run failed and exits non-zero.
"""

from __future__ import annotations

import sys
import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from decimal import Decimal

import psycopg

from . import db
from .calendar import last_completed_session, symbol_and_calendar
from .config import ConfigError, Settings, load_settings
from .fx import FrankfurterFx, FxProvider, fx_table
from .http import UpstreamError
from .monitoring import init_error_tracking, log, report
from .prices import PriceProvider, ProviderNotConfigured, get_price_provider
from .t212 import CASH, INSTRUMENTS, POSITIONS, T212Client, auth_header

# How far back collect looks for missing closes. Older gaps are a job for backfill, run by hand.
RECENT_DAYS = 10


def collect(
    conn: psycopg.Connection,
    settings: Settings,
    broker: T212Client,
    fx: FxProvider,
    price_provider: Callable[[], PriceProvider] | None = None,
    now: datetime | None = None,
) -> db.Run:
    now = now or datetime.now(UTC)
    today = now.astimezone(UTC).date()
    secrets = [settings.t212_api_key, settings.t212_api_secret]
    if settings.t212_api_key:
        secrets.append(auth_header(settings.t212_api_key, settings.t212_api_secret))
    get_prices = price_provider or (lambda: get_price_provider(settings.price_provider))

    with db.run_log(conn, "collect", settings.code_version, secrets) as run:
        positions = broker.positions()
        cash = broker.cash()

        known = db.instruments_by_broker_ticker(conn)
        unknown = {p.ticker for p in positions} - set(known)
        if unknown:
            for meta in broker.instruments(unknown):
                ticker, calendar = symbol_and_calendar(meta.ticker, meta.currency)
                db.ensure_instrument(
                    conn,
                    broker_ticker=meta.ticker,
                    ticker=ticker,
                    name=meta.name,
                    currency=meta.currency,
                    isin=meta.isin,
                    exchange_calendar=calendar,
                )
            known = db.instruments_by_broker_ticker(conn)

        if settings.capture_raw:
            for endpoint in (POSITIONS, CASH, INSTRUMENTS):
                if endpoint in broker.last_payloads:
                    db.store_raw_payload(conn, run.id, "trading212", endpoint, broker.last_payloads[endpoint])

        # One timestamp for the whole run, so a snapshot is a consistent set.
        snapshots: list[db.SnapshotRow] = []
        rates: dict[str, Decimal] = {}
        for p in positions:
            ref = known.get(p.ticker)
            if ref is None:
                run.fail_symbol(p.ticker, "no instrument metadata from the broker")
                continue
            try:
                if ref.currency not in rates:
                    rates[ref.currency] = fx_table(fx, ref.currency, today - timedelta(days=10), today).on(today)
            except UpstreamError as exc:
                run.fail_symbol(ref.ticker, f"fx: {exc}")
                continue
            snapshots.append(
                db.SnapshotRow(ref.id, p.quantity, p.average_price, p.current_price, ref.currency, rates[ref.currency])
            )
        run.rows_written += db.insert_snapshots(conn, now, snapshots)
        run.rows_written += db.insert_cash(conn, now, cash.free, cash.invested, cash.total)
        run.symbols_ok += len(snapshots)

        tracked = db.tracked_instruments(conn)
        try:
            provider = get_prices()
        except ProviderNotConfigured as exc:
            run.fail_step("prices", str(exc), len(tracked))
            return run
        for ref in tracked:
            try:
                end = last_completed_session(ref.exchange_calendar, now)
                last = db.last_price_date(conn, ref.id)
                start = (
                    max(last + timedelta(days=1), end - timedelta(days=RECENT_DAYS))
                    if last
                    else end - timedelta(days=RECENT_DAYS)
                )
                if start > end:
                    run.symbols_ok += 1
                    continue
                closes = provider.daily_closes(ref, start, end)
                table = fx_table(fx, ref.currency, start, end)
                rates_by_day = {c.trade_date: table.on(c.trade_date) for c in closes}
                run.rows_written += db.upsert_prices(conn, ref.id, closes, rates_by_day, provider.source)
                run.symbols_ok += 1
            except (UpstreamError, ValueError) as exc:
                run.fail_symbol(ref.ticker, f"prices: {exc}")
    return run


def main() -> int:
    """One JSON log line per event (guide chapter 32); ingest_runs holds the durable summary."""
    try:
        settings = load_settings()
        settings.require_broker()
    except ConfigError as exc:
        log("collect.config_error", error=str(exc))
        return 2
    assert settings.t212_api_key is not None
    init_error_tracking(settings.sentry_dsn, settings.secrets, settings.code_version)
    started = time.monotonic()
    log("collect.start", code_version=settings.code_version)
    broker = T212Client(settings.t212_api_key, settings.t212_api_secret, settings.t212_env)
    with db.connect(settings.database_url) as conn:
        try:
            run = collect(conn, settings, broker, FrankfurterFx())
        except Exception as exc:  # already recorded in ingest_runs; say so and fail the job
            log("collect.failed", error=db.scrub(str(exc), settings.secrets), ms=_ms(started))
            report(exc)
            return 1
        finally:
            broker.close()
    for f in run.failures:
        log("collect.symbol_failed", detail=db.scrub(f, settings.secrets))
    log(
        "collect.done",
        run_id=run.id,
        rows=run.rows_written,
        symbols_ok=run.symbols_ok,
        symbols_failed=run.symbols_failed,
        ms=_ms(started),
    )
    return 1 if run.symbols_failed else 0


def _ms(started: float) -> int:
    return round((time.monotonic() - started) * 1000)


if __name__ == "__main__":
    sys.exit(main())
