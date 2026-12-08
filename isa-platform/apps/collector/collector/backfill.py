"""One-off historical load. Run rarely, by hand, overnight; never on a schedule.

    python -m collector.backfill --years 10 [--ticker AAPL] [--pause 1.5]

Ten years rather than one: a correlation matrix or a volatility model needs to have seen stress to estimate
stress. Deliberately a separate script from collect, so nobody is ever afraid to rerun collect.
"""

from __future__ import annotations

import argparse
import sys
import time
from datetime import UTC, datetime, timedelta

import psycopg

from . import db
from .calendar import last_completed_session
from .config import ConfigError, Settings, load_settings
from .fx import FrankfurterFx, FxProvider, fx_table
from .http import UpstreamError
from .prices import PriceProvider, ProviderNotConfigured, get_price_provider


def backfill(
    conn: psycopg.Connection,
    settings: Settings,
    provider: PriceProvider,
    fx: FxProvider,
    *,
    years: int,
    ticker: str | None = None,
    pause: float = 1.5,
    now: datetime | None = None,
) -> db.Run:
    now = now or datetime.now(UTC)
    with db.run_log(conn, "backfill", settings.code_version) as run:
        instruments = [i for i in db.tracked_instruments(conn) if ticker is None or i.ticker == ticker]
        if ticker and not instruments:
            raise ValueError(f"{ticker} is neither held nor on the watchlist")
        for n, ref in enumerate(instruments):
            if n:
                time.sleep(pause)  # more courteous than the provider's limit requires
            try:
                end = last_completed_session(ref.exchange_calendar, now)
                start = end - timedelta(days=round(365.25 * years))
                closes = provider.daily_closes(ref, start, end)
                table = fx_table(fx, ref.currency, start, end)
                rates = {c.trade_date: table.on(c.trade_date) for c in closes}
                run.rows_written += db.upsert_prices(conn, ref.id, closes, rates, provider.source)
                run.symbols_ok += 1
                print(f"  {ref.ticker}: {len(closes)} closes from {start} to {end}")
            except (UpstreamError, ValueError) as exc:
                run.fail_symbol(ref.ticker, str(exc))
    return run


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--years", type=int, default=10)
    parser.add_argument("--ticker")
    parser.add_argument("--pause", type=float, default=1.5, help="seconds between instruments")
    args = parser.parse_args(argv)
    try:
        settings = load_settings()
        provider = get_price_provider(settings.price_provider)
    except (ConfigError, ProviderNotConfigured) as exc:
        print(exc, file=sys.stderr)
        return 2
    with db.connect(settings.database_url) as conn:
        try:
            run = backfill(
                conn, settings, provider, FrankfurterFx(), years=args.years, ticker=args.ticker, pause=args.pause
            )
        except Exception as exc:
            print(f"backfill failed: {exc}", file=sys.stderr)
            return 1
    print(f"backfill run {run.id}: {run.rows_written} rows, {run.symbols_ok} ok, {run.symbols_failed} failed")
    return 1 if run.symbols_failed else 0


if __name__ == "__main__":
    sys.exit(main())
