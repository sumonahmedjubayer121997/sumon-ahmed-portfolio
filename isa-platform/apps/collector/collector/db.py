"""Postgres access for the collector: the run log, upserts into raw tables, and raw payload capture."""

from __future__ import annotations

import json
import re
from collections.abc import Iterable
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import Decimal
from typing import Any

import psycopg
from psycopg.types.json import Jsonb

from .prices import Close, InstrumentRef


def connect(database_url: str) -> psycopg.Connection:
    return psycopg.connect(database_url, autocommit=True)


# ---------- the run log: silence is the enemy ----------


@dataclass
class Run:
    id: int
    kind: str
    rows_written: int = 0
    symbols_ok: int = 0
    symbols_failed: int = 0
    failures: list[str] = field(default_factory=list)

    def fail_symbol(self, symbol: str, reason: str) -> None:
        self.symbols_failed += 1
        self.failures.append(f"{symbol}: {reason}")

    def fail_step(self, step: str, reason: str, symbols: int) -> None:
        """A whole step failed (for example, no price provider): every symbol it covered counts as failed."""
        self.symbols_failed += symbols
        self.failures.append(f"{step}: {reason}")


_SECRETS = re.compile(r"(Basic\s+)[A-Za-z0-9+/=]+|(api[_-]?key=)[^&\s]+", re.IGNORECASE)


def scrub(text: str, secrets: Iterable[str | None] = ()) -> str:
    """Remove credentials from a message before it is stored or printed."""
    for s in secrets:
        if s:
            text = text.replace(s, "[redacted]")
    return _SECRETS.sub(lambda m: (m.group(1) or m.group(2)) + "[redacted]", text)[:2000]


@contextmanager
def run_log(conn: psycopg.Connection, kind: str, code_version: str, secrets: Iterable[str | None] = ()):
    """Writes the run row at the start with status 'running' and updates it at the end.

    A run that dies violently leaves a 'running' row that never completed, which is itself the signal.
    Symbol failures mark the run failed: a partial failure must be as visible as a total one.
    """
    secrets = list(secrets)
    row = conn.execute(
        "insert into ingest_runs (kind, status, code_version) values (%s, 'running', %s) returning id",
        (kind, code_version),
    ).fetchone()
    assert row is not None
    run = Run(id=row[0], kind=kind)
    try:
        yield run
    except BaseException as exc:
        message = scrub(f"{type(exc).__name__}: {exc}", secrets)
        if run.failures:
            message += " | " + "; ".join(run.failures)
        _finish(conn, run, "failed", message)
        raise
    status = "failed" if run.symbols_failed else "ok"
    error = scrub("; ".join(run.failures), secrets) if run.failures else None
    _finish(conn, run, status, error)


def _finish(conn: psycopg.Connection, run: Run, status: str, error: str | None) -> None:
    conn.execute(
        """update ingest_runs set finished_at = now(), status = %s, rows_written = %s, symbols_ok = %s,
           symbols_failed = %s, error = %s, detail = %s where id = %s""",
        (
            status,
            run.rows_written,
            run.symbols_ok,
            run.symbols_failed,
            error,
            Jsonb({"failures": run.failures}),
            run.id,
        ),
    )


def store_raw_payload(conn: psycopg.Connection, run_id: int, source: str, endpoint: str, payload: Any) -> None:
    conn.execute(
        "insert into raw_payloads (ingest_run_id, source, endpoint, payload) values (%s, %s, %s, %s)",
        (run_id, source, endpoint, Jsonb(payload, dumps=_dumps)),
    )


def _dumps(obj: Any) -> str:
    return json.dumps(obj, default=lambda o: str(o) if isinstance(o, Decimal) else repr(o))


# ---------- reference ----------


def ensure_instrument(
    conn: psycopg.Connection,
    *,
    broker_ticker: str,
    ticker: str,
    name: str,
    currency: str,
    isin: str | None,
    exchange_calendar: str | None,
) -> int:
    """Insert or refresh an instrument from broker metadata. Never touches my own fields (sector, theme, core)."""
    row = conn.execute(
        """insert into instruments (broker_ticker, ticker, name, currency, isin, exchange_calendar)
           values (%s, %s, %s, %s, %s, %s)
           on conflict (broker_ticker) do update
             set name = excluded.name, isin = coalesce(excluded.isin, instruments.isin)
           returning id""",
        (broker_ticker, ticker, name, currency.upper(), isin, exchange_calendar),
    ).fetchone()
    assert row is not None
    return int(row[0])


def instruments_by_broker_ticker(conn: psycopg.Connection) -> dict[str, InstrumentRef]:
    rows = conn.execute(
        "select id, ticker, currency, exchange_calendar, broker_ticker from instruments where broker_ticker is not null"
    ).fetchall()
    return {r[4]: InstrumentRef(int(r[0]), r[1], r[2].strip(), r[3]) for r in rows}


def tracked_instruments(conn: psycopg.Connection) -> list[InstrumentRef]:
    """Every instrument held in the latest snapshot or on the watchlist: the ones that need daily prices."""
    rows = conn.execute(
        """select i.id, i.ticker, i.currency, i.exchange_calendar
           from instruments i
           where i.id in (
             select instrument_id from position_snapshots
             where captured_at = (select max(captured_at) from position_snapshots)
             union select instrument_id from watchlist)
           order by i.ticker"""
    ).fetchall()
    return [InstrumentRef(int(r[0]), r[1], r[2].strip(), r[3]) for r in rows]


# ---------- raw ----------


@dataclass(frozen=True)
class SnapshotRow:
    instrument_id: int
    quantity: Decimal
    avg_price: Decimal
    current_price: Decimal
    currency: str
    fx_rate_to_gbp: Decimal


def insert_snapshots(
    conn: psycopg.Connection, captured_at: datetime, rows: list[SnapshotRow], source: str = "trading212"
) -> int:
    written = 0
    for r in rows:
        cur = conn.execute(
            """insert into position_snapshots
                 (captured_at, instrument_id, quantity, avg_price, current_price, currency, fx_rate_to_gbp, source)
               values (%s, %s, %s, %s, %s, %s, %s, %s)
               on conflict (instrument_id, captured_at) do nothing""",
            (
                captured_at,
                r.instrument_id,
                r.quantity,
                r.avg_price,
                r.current_price,
                r.currency,
                r.fx_rate_to_gbp,
                source,
            ),
        )
        written += cur.rowcount
    return written


def insert_cash(
    conn: psycopg.Connection,
    captured_at: datetime,
    free: Decimal,
    invested: Decimal | None,
    total: Decimal | None,
    source: str = "trading212",
) -> int:
    cur = conn.execute(
        """insert into cash_snapshots (captured_at, free, invested, total, source) values (%s, %s, %s, %s, %s)
           on conflict (captured_at) do nothing""",
        (captured_at, free, invested, total, source),
    )
    return cur.rowcount


UPSERT_PRICE = """
insert into prices (instrument_id, trade_date, close_native, currency, fx_rate_to_gbp, volume, source)
values (%(instrument_id)s, %(trade_date)s, %(close)s, %(currency)s, %(fx)s, %(volume)s, %(source)s)
on conflict (instrument_id, trade_date) do update
  set close_native = excluded.close_native,
      fx_rate_to_gbp = excluded.fx_rate_to_gbp,
      source = excluded.source,
      fetched_at = now()
  where (prices.close_native, prices.fx_rate_to_gbp) is distinct from (excluded.close_native, excluded.fx_rate_to_gbp)
"""


def upsert_prices(
    conn: psycopg.Connection, instrument_id: int, closes: list[Close], fx: dict[date, Decimal], source: str
) -> int:
    """Idempotent: a rerun conflicts, and only rows whose value actually changed are rewritten, so fetched_at
    keeps meaning "when did this value last move"."""
    written = 0
    with conn.transaction():
        for c in closes:
            cur = conn.execute(
                UPSERT_PRICE,
                {
                    "instrument_id": instrument_id,
                    "trade_date": c.trade_date,
                    "close": c.close,
                    "currency": c.currency,
                    "fx": fx[c.trade_date],
                    "volume": c.volume,
                    "source": source,
                },
            )
            written += cur.rowcount
    return written


def last_price_date(conn: psycopg.Connection, instrument_id: int) -> date | None:
    row = conn.execute("select max(trade_date) from prices where instrument_id = %s", (instrument_id,)).fetchone()
    return row[0] if row else None
