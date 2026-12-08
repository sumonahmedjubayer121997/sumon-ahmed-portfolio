"""Clearly labelled synthetic data for local development, so the API and later the screens have something to
show before real credentials exist.

    python -m collector.sample_seed          (npm run db:seed:sample)

Every row it writes carries source = 'sample', and every instrument name ends "(synthetic)". It refuses to
run against a database holding any real data, so sample and real figures can never mix.
"""

from __future__ import annotations

import math
import random
import sys
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal

import psycopg

from . import db
from .calendar import last_completed_session, trading_days
from .config import ConfigError, load_settings
from .prices import InstrumentRef, SampleProvider

SOURCE = "sample"


@dataclass(frozen=True)
class SampleInstrument:
    ticker: str
    broker_ticker: str
    name: str
    currency: str
    calendar: str
    sector: str
    theme: str
    is_core: bool
    annual_vol: float
    start_price: float
    quantity: Decimal
    target: Decimal


INSTRUMENTS = [
    SampleInstrument(
        "SGLB.L",
        "SGLBl_EQ",
        "Sample Global Equity Index (synthetic)",
        "GBX",
        "XLON",
        "Diversified",
        "Core index",
        True,
        0.15,
        8000,
        Decimal(450),
        Decimal("0.55"),
    ),
    SampleInstrument(
        "SGLT.L",
        "SGLTl_EQ",
        "Sample Gilt Fund (synthetic)",
        "GBP",
        "XLON",
        "Bonds",
        "Defensive",
        True,
        0.07,
        100,
        Decimal(60),
        Decimal("0.15"),
    ),
    SampleInstrument(
        "SUSA",
        "SUSA_US_EQ",
        "Sample US Software Co (synthetic)",
        "USD",
        "XNYS",
        "Technology",
        "Quality growth",
        False,
        0.28,
        300,
        Decimal(9),
        Decimal("0.10"),
    ),
    SampleInstrument(
        "SCHP",
        "SCHP_US_EQ",
        "Sample Semiconductor Co (synthetic)",
        "USD",
        "XNYS",
        "Technology",
        "Quality growth",
        False,
        0.45,
        120,
        Decimal(25),
        Decimal("0.10"),
    ),
    SampleInstrument(
        "SUKD.L",
        "SUKDl_EQ",
        "Sample UK Consumer Staples Co (synthetic)",
        "GBX",
        "XLON",
        "Consumer Staples",
        "Income",
        False,
        0.2,
        2500,
        Decimal(140),
        Decimal("0.10"),
    ),
]
WATCH = SampleInstrument(
    "SWAT",
    "SWAT_US_EQ",
    "Sample Watchlist Co (synthetic)",
    "USD",
    "XNYS",
    "Healthcare",
    "Watch",
    False,
    0.3,
    150,
    Decimal(0),
    Decimal(0),
)


# Where each synthetic instrument is registered: a global fund in Ireland, a gilt fund and a UK company in Britain.
DOMICILE = {"SGLB.L": "IE", "SGLT.L": "GB", "SUSA": "US", "SCHP": "NL", "SUKD.L": "GB", "SWAT": "US"}


def has_real_data(conn: psycopg.Connection) -> bool:
    row = conn.execute(
        """select exists(select 1 from prices where source <> 'sample')
               or exists(select 1 from position_snapshots where source <> 'sample')
               or exists(select 1 from cash_snapshots where source <> 'sample')"""
    ).fetchone()
    return bool(row and row[0])


def sample_usd_gbp(days: list[date]) -> dict[date, Decimal]:
    rng = random.Random(20261208)
    rate = 0.78
    out: dict[date, Decimal] = {}
    for d in days:
        rate *= math.exp(rng.gauss(0, 0.005))
        out[d] = Decimal(f"{rate:.6f}")
    return out


def seed(conn: psycopg.Connection, code_version: str, now: datetime | None = None, years: int = 10) -> db.Run:
    now = now or datetime.now(UTC)
    if has_real_data(conn):
        raise RuntimeError("This database holds real data. Sample data is only for an empty development database.")
    with db.run_log(conn, "sample-seed", code_version) as run:
        refs: dict[str, tuple[SampleInstrument, InstrumentRef]] = {}
        for s in [*INSTRUMENTS, WATCH]:
            iid = db.ensure_instrument(
                conn,
                broker_ticker=s.broker_ticker,
                ticker=s.ticker,
                name=s.name,
                currency=s.currency,
                isin=None,
                exchange_calendar=s.calendar,
            )
            conn.execute(
                "update instruments set sector = %s, theme = %s, is_core = %s, domicile = %s where id = %s",
                (s.sector, s.theme, s.is_core, DOMICILE[s.ticker], iid),
            )
            refs[s.ticker] = (s, InstrumentRef(iid, s.ticker, s.currency, s.calendar))
        conn.execute(
            "insert into watchlist (instrument_id, intrinsic_value, mos_target, thesis) values (%s, 180, 0.25, %s) "
            "on conflict (instrument_id) do nothing",
            (refs[WATCH.ticker][1].id, "Synthetic example: a business to buy only below its maximum price."),
        )

        # Ten years of prices, and USD rates for every New York session in that span.
        start = now.date() - timedelta(days=round(365.25 * years))
        usd = sample_usd_gbp(trading_days("XNYS", start - timedelta(days=10), now.date()))
        closes_by_ticker = {}
        for s, ref in refs.values():
            provider = SampleProvider(annual_vol=s.annual_vol, start_price=s.start_price)
            closes = provider.daily_closes(ref, start, last_completed_session(s.calendar, now))
            closes_by_ticker[s.ticker] = closes
            rates = {c.trade_date: _rate(s.currency, c.trade_date, usd) for c in closes}
            run.rows_written += db.upsert_prices(conn, ref.id, closes, rates, SOURCE)
            run.symbols_ok += 1

        # Daily snapshots for the last 30 London sessions, captured at 16:37 UTC, valued at that day's close.
        held = [refs[s.ticker] for s in INSTRUMENTS]
        days = trading_days("XLON", now.date() - timedelta(days=60), last_completed_session("XLON", now))[-30:]
        for d in days:
            captured = datetime.combine(d, time(16, 37), tzinfo=UTC)
            rows = []
            for s, ref in held:
                closes = [c for c in closes_by_ticker[s.ticker] if c.trade_date <= d]
                if not closes:
                    continue
                current = closes[-1].close
                cost = closes[max(0, len(closes) - 500)].close  # bought about two years earlier
                rows.append(
                    db.SnapshotRow(
                        ref.id, s.quantity, cost, current, s.currency, _rate(s.currency, closes[-1].trade_date, usd)
                    )
                )
            run.rows_written += db.insert_snapshots(conn, captured, rows, source=SOURCE)
            run.rows_written += db.insert_cash(conn, captured, Decimal("1250.00"), None, None, source=SOURCE)

        # An illustrative policy, proposed 60 days ago so the 14-day cooling period has passed.
        proposed = now - timedelta(days=60)
        row = conn.execute(
            """insert into policy_versions (proposed_at, effective_from, max_position_at_cost,
                 max_position_after_growth, max_sector, max_satellites_total, max_satellite_count,
                 min_position_gbp, rebalance_band, note)
               values (%s, %s, 0.10, 0.15, 0.35, 0.40, 5, 500, 0.05,
                       'Sample policy (synthetic); replace with your own.')
               returning id""",
            (proposed, (proposed + timedelta(days=14)).date()),
        ).fetchone()
        assert row is not None
        for s, ref in held:
            conn.execute(
                "insert into targets (policy_version_id, instrument_id, target) values (%s, %s, %s)",
                (row[0], ref.id, s.target),
            )

        today = now.date()
        conn.execute(
            """insert into journal (entry_date, action, instrument_id, size_gbp, price, thesis, must_be_true,
                 would_prove_wrong, premortem, emotional_state, holding_period, review_6m, review_12m)
               values (%s, 'sell', %s, 2000, 240, 'Synthetic example entry.', 'Synthetic.', 'Synthetic.', null, 5,
                       '5 years', %s, %s),
                      (%s, 'buy', %s, 3000, 95, 'Synthetic example entry.', 'Synthetic.', 'Synthetic.', null, 2,
                       '10 years', %s, %s)""",
            (
                today - timedelta(days=2),
                refs["SCHP"][1].id,
                today + timedelta(days=180),
                today + timedelta(days=365),
                today - timedelta(days=178),
                refs["SGLB.L"][1].id,
                today + timedelta(days=2),
                today + timedelta(days=187),
            ),
        )
    return run


def _rate(currency: str, d: date, usd: dict[date, Decimal]) -> Decimal:
    if currency == "GBP":
        return Decimal(1)
    if currency == "GBX":
        return Decimal("0.01")
    return usd[d]


def main() -> int:
    try:
        settings = load_settings()
    except ConfigError as exc:
        print(exc, file=sys.stderr)
        return 2
    with db.connect(settings.database_url) as conn:
        try:
            run = seed(conn, settings.code_version)
        except RuntimeError as exc:
            print(exc, file=sys.stderr)
            return 1
    print(f"Seeded synthetic sample data (run {run.id}): {run.rows_written} rows. Every row has source = 'sample'.")
    print("Next: npm run compute")
    return 0


if __name__ == "__main__":
    sys.exit(main())
