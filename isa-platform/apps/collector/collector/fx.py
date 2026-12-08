"""Exchange rates to pounds.

GBP is 1 and GBX (pence, how London quotes most shares) is 0.01: constants, never fetched. Other currencies
come from ECB reference rates via the Frankfurter API (free, no key, published on ECB working days). For a
trading day with no ECB fix (an ECB holiday that is not a market holiday) the most recent earlier fix is used;
the rate is stored beside every price, so which rate was used is always visible.
"""

from __future__ import annotations

from bisect import bisect_right
from datetime import date, timedelta
from decimal import Decimal
from typing import Protocol

import httpx

from .http import UpstreamError, get_json

FIXED = {"GBP": Decimal(1), "GBX": Decimal("0.01")}


class FxProvider(Protocol):
    source: str

    def rates_to_gbp(self, currency: str, start: date, end: date) -> dict[date, Decimal]: ...


class FxTable:
    """Rates for one currency, looked up as of a date (the latest fix on or before it)."""

    def __init__(self, currency: str, rates: dict[date, Decimal]):
        self.currency = currency
        self._dates = sorted(rates)
        self._rates = rates

    def on(self, d: date) -> Decimal:
        if self.currency in FIXED:
            return FIXED[self.currency]
        i = bisect_right(self._dates, d)
        if i == 0:
            raise UpstreamError(f"no {self.currency}/GBP rate on or before {d.isoformat()}")
        found = self._dates[i - 1]
        if (d - found).days > 7:
            raise UpstreamError(f"latest {self.currency}/GBP rate before {d.isoformat()} is from {found.isoformat()}")
        return self._rates[found]


class FrankfurterFx:
    source = "frankfurter-ecb"
    base = "https://api.frankfurter.app"

    def __init__(self, client: httpx.Client | None = None):
        self._client = client or httpx.Client(timeout=30.0)

    def rates_to_gbp(self, currency: str, start: date, end: date) -> dict[date, Decimal]:
        currency = currency.upper()
        if currency in FIXED:
            return {}
        # Start a week early so a range beginning on an ECB holiday still has a prior fix to fall back on.
        lo = (start - timedelta(days=7)).isoformat()
        payload = get_json(self._client, f"{self.base}/{lo}..{end.isoformat()}", params={"from": currency, "to": "GBP"})
        try:
            return {date.fromisoformat(d): Decimal(v["GBP"]) for d, v in payload["rates"].items()}
        except (KeyError, TypeError, ValueError) as exc:
            raise UpstreamError(f"frankfurter: unexpected response shape for {currency}") from exc


def fx_table(provider: FxProvider, currency: str, start: date, end: date) -> FxTable:
    currency = currency.upper()
    if currency in FIXED:
        return FxTable(currency, {})
    return FxTable(currency, provider.rates_to_gbp(currency, start, end))
