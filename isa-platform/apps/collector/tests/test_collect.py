"""The step 15-16 checks, against real Postgres: reruns never duplicate, failures always leave a trace."""

from __future__ import annotations

import json
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal

import httpx
import pytest

from collector.collect import collect
from collector.config import load_settings
from collector.http import UpstreamError
from collector.prices import ProviderNotConfigured, SampleProvider
from collector.sample_seed import seed
from collector.t212 import T212Client

NOW = datetime(2026, 12, 8, 22, 37, tzinfo=UTC)
KEY, SECRET = "test-key-abcdef", "test-secret-123456"

POSITIONS = [
    {"ticker": "AAPL_US_EQ", "quantity": 3.5, "averagePrice": 187.12, "currentPrice": 293.1},
    {"ticker": "VUSAl_EQ", "quantity": 120, "averagePrice": 8100.5, "currentPrice": 9512.5},
]
INSTRUMENTS = [
    {"ticker": "AAPL_US_EQ", "name": "Apple", "isin": "US0378331005", "currencyCode": "USD", "type": "STOCK"},
    {"ticker": "VUSAl_EQ", "name": "Vanguard S&P 500", "isin": "IE00B3XXRP09", "currencyCode": "GBX", "type": "ETF"},
    {"ticker": "OTHER_US_EQ", "name": "Not mine", "currencyCode": "USD"},
]


def broker(status: int = 200, positions=POSITIONS) -> T212Client:
    def handler(request: httpx.Request) -> httpx.Response:
        if status != 200:
            return httpx.Response(status)
        body = {
            "/api/v0/equity/portfolio": positions,
            "/api/v0/equity/account/cash": {"free": 1250.5, "invested": 30000, "total": 31250.5},
            "/api/v0/equity/metadata/instruments": INSTRUMENTS,
        }[request.url.path]
        return httpx.Response(200, text=json.dumps(body))

    return T212Client(KEY, SECRET, "live", client=httpx.Client(transport=httpx.MockTransport(handler)))


class FlatFx:
    source = "test"

    def rates_to_gbp(self, currency, start, end):
        days = (start + timedelta(n) for n in range((end - start).days + 1))
        return {d: Decimal("0.79") for d in days}


def settings(provider: str | None = None):
    env = {"DATABASE_URL": "postgres://x/y", "T212_API_KEY": KEY, "T212_API_SECRET": SECRET, "CODE_VERSION": "test"}
    if provider:
        env["PRICE_PROVIDER"] = provider
    return load_settings(env)


def counts(conn):
    return {
        t: conn.execute(f"select count(*) from {t}").fetchone()[0]
        for t in ("instruments", "position_snapshots", "cash_snapshots", "prices")
    }


def last_run(conn):
    return conn.execute(
        "select status, rows_written, symbols_ok, symbols_failed, error from ingest_runs order by id desc limit 1"
    ).fetchone()


def test_three_runs_with_the_same_data_write_rows_once(conn):
    def run():
        return collect(conn, settings(), broker(), FlatFx(), price_provider=lambda: SampleProvider(), now=NOW)

    run()
    after_first = counts(conn)
    run()
    run()
    assert counts(conn) == after_first
    assert after_first["instruments"] == 2  # only the instruments held, not the broker's whole list
    assert after_first["position_snapshots"] == 2
    assert after_first["prices"] > 0
    status, *_ = last_run(conn)
    assert status == "ok"


def test_pence_are_stored_as_gbx_with_a_rate_of_one_hundredth(conn):
    collect(conn, settings(), broker(), FlatFx(), price_provider=lambda: SampleProvider(), now=NOW)
    row = conn.execute(
        """select s.currency, s.fx_rate_to_gbp, s.value_gbp from position_snapshots s
           join instruments i on i.id = s.instrument_id where i.ticker = 'VUSA.L'"""
    ).fetchone()
    assert row[0] == "GBX" and row[1] == Decimal("0.01")
    assert row[2] == Decimal("11415.0000")  # 120 × 9512.5p = £11,415


def test_a_revoked_key_is_recorded_as_a_failed_run_with_a_readable_error(conn):
    with pytest.raises(Exception, match="401 unauthorised"):
        collect(conn, settings(), broker(status=401), FlatFx(), now=NOW)
    status, _, _, _, error = last_run(conn)
    assert status == "failed"
    assert "401 unauthorised" in error
    assert KEY not in error and SECRET not in error


def test_no_price_provider_fails_the_run_loudly_but_keeps_the_positions(conn):
    def unset():
        raise ProviderNotConfigured("PRICE_PROVIDER is not set")

    run = collect(conn, settings(), broker(), FlatFx(), price_provider=unset, now=NOW)
    status, rows, ok, failed, error = last_run(conn)
    assert status == "failed"
    assert ok == 2 and failed == 2
    assert "PRICE_PROVIDER is not set" in error
    assert counts(conn)["position_snapshots"] == 2
    assert run.symbols_failed == 2


def test_an_empty_portfolio_is_a_successful_run_with_nothing_written(conn):
    collect(conn, settings(), broker(positions=[]), FlatFx(), price_provider=lambda: SampleProvider(), now=NOW)
    status, rows, ok, failed, _ = last_run(conn)
    assert (status, ok, failed) == ("ok", 0, 0)
    assert counts(conn)["position_snapshots"] == 0


def test_raw_payloads_are_kept_for_tracing(conn):
    collect(conn, settings(), broker(), FlatFx(), price_provider=lambda: SampleProvider(), now=NOW)
    endpoints = {r[0] for r in conn.execute("select endpoint from raw_payloads").fetchall()}
    assert endpoints == {"/equity/portfolio", "/equity/account/cash", "/equity/metadata/instruments"}


def test_collect_only_fetches_recent_closes_on_trading_days(conn):
    collect(conn, settings(), broker(), FlatFx(), price_provider=lambda: SampleProvider(), now=NOW)
    days = [r[0] for r in conn.execute("select distinct trade_date from prices order by 1").fetchall()]
    assert all(d.weekday() < 5 for d in days)
    assert max(days) == date(2026, 12, 8)
    assert min(days) >= date(2026, 11, 28)


def test_sample_seed_labels_everything_and_refuses_real_data(conn):
    seed(conn, "test", now=NOW, years=2)
    sources = {r[0] for r in conn.execute("select distinct source from prices").fetchall()}
    assert sources == {"sample"}
    names = [r[0] for r in conn.execute("select name from instruments").fetchall()]
    assert all(n.endswith("(synthetic)") for n in names)

    conn.execute("update prices set source = 'real-provider' where ctid in (select ctid from prices limit 1)")
    with pytest.raises(RuntimeError, match="holds real data"):
        seed(conn, "test", now=NOW, years=2)


class FailsFor(SampleProvider):
    """The sample provider, except one ticker's request fails as an upstream outage would."""

    def __init__(self, ticker: str):
        super().__init__()
        self.ticker = ticker

    def daily_closes(self, instrument, start, end):
        if instrument.ticker == self.ticker:
            raise UpstreamError(f"prices for {instrument.ticker}: 503 service unavailable")
        return super().daily_closes(instrument, start, end)


def test_a_partial_failure_writes_the_good_symbols_and_counts_the_bad_one(conn):
    run = collect(conn, settings(), broker(), FlatFx(), price_provider=lambda: FailsFor("AAPL"), now=NOW)
    status, _, ok, failed, error = last_run(conn)
    assert status == "failed"  # any failure marks the run, so it can notify
    assert (ok, failed) == (3, 1)  # two snapshots and VUSA's prices ok; AAPL's prices failed
    assert "AAPL" in error and "503" in error
    priced = {
        r[0]
        for r in conn.execute("select distinct i.ticker from prices p join instruments i on i.id = p.instrument_id")
    }
    assert priced == {"VUSA.L"}
    assert run.symbols_failed == 1


def test_an_unexpected_extra_field_is_ignored_silently(conn):
    with_extra = [{**p, "someNewField": {"nested": [1, 2]}, "ppl": 12.5} for p in POSITIONS]
    collect(conn, settings(), broker(positions=with_extra), FlatFx(), price_provider=lambda: SampleProvider(), now=NOW)
    status, *_ = last_run(conn)
    assert status == "ok"
    assert counts(conn)["position_snapshots"] == 2
