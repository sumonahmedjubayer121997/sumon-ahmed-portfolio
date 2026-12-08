from datetime import date
from decimal import Decimal

import httpx
import pytest

from collector.fx import FrankfurterFx, FxTable, fx_table
from collector.http import UpstreamError


def test_pence_and_pounds_are_constants():
    class NoNetwork:
        source = "none"

        def rates_to_gbp(self, *_):
            raise AssertionError("must not be called")

    assert fx_table(NoNetwork(), "GBX", date(2026, 1, 1), date(2026, 1, 2)).on(date(2026, 1, 2)) == Decimal("0.01")
    assert fx_table(NoNetwork(), "GBP", date(2026, 1, 1), date(2026, 1, 2)).on(date(2026, 1, 2)) == 1


def test_uses_the_latest_fix_on_or_before_the_date():
    t = FxTable("USD", {date(2026, 12, 24): Decimal("0.79"), date(2026, 12, 29): Decimal("0.80")})
    assert t.on(date(2026, 12, 24)) == Decimal("0.79")
    assert t.on(date(2026, 12, 28)) == Decimal("0.79")  # no ECB fix over Christmas
    with pytest.raises(UpstreamError):
        t.on(date(2026, 12, 1))


def test_refuses_a_rate_more_than_a_week_old():
    t = FxTable("USD", {date(2026, 11, 1): Decimal("0.79")})
    with pytest.raises(UpstreamError, match="is from 2026-11-01"):
        t.on(date(2026, 12, 1))


def test_frankfurter_parses_a_time_series_to_decimal():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["from"] == "USD" and request.url.params["to"] == "GBP"
        return httpx.Response(200, text='{"rates": {"2026-12-07": {"GBP": 0.7891}, "2026-12-08": {"GBP": 0.7902}}}')

    fx = FrankfurterFx(httpx.Client(transport=httpx.MockTransport(handler)))
    rates = fx.rates_to_gbp("USD", date(2026, 12, 7), date(2026, 12, 8))
    assert rates[date(2026, 12, 8)] == Decimal("0.7902")
