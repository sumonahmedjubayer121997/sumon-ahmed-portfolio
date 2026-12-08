"""Daily closing prices.

The provider is not chosen yet (docs/DECISIONS.md D-011). Until it is, collection records a readable failure
for the price step instead of inventing numbers. SampleProvider generates synthetic prices for local
development only; its rows carry source = 'sample', and it is used by sample_seed, never by collect.
"""

from __future__ import annotations

import hashlib
import math
import random
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Protocol

from .calendar import trading_days


@dataclass(frozen=True)
class Close:
    trade_date: date
    close: Decimal
    currency: str
    volume: int | None = None


@dataclass(frozen=True)
class InstrumentRef:
    id: int
    ticker: str
    currency: str
    exchange_calendar: str | None


class PriceProvider(Protocol):
    source: str

    def daily_closes(self, instrument: InstrumentRef, start: date, end: date) -> list[Close]: ...


class ProviderNotConfigured(Exception):
    pass


def get_price_provider(name: str | None) -> PriceProvider:
    if not name:
        raise ProviderNotConfigured(
            "PRICE_PROVIDER is not set, so no closing prices were collected. Choose a provider (DECISIONS.md D-011)."
        )
    if name == "sample":
        raise ProviderNotConfigured(
            "PRICE_PROVIDER=sample is for local development via `npm run db:seed:sample`, never for collection."
        )
    raise ProviderNotConfigured(f"Unknown PRICE_PROVIDER {name!r}. No provider is implemented yet (D-011).")


class SampleProvider:
    """Deterministic synthetic prices: a random walk seeded by the ticker, on the instrument's trading days."""

    source = "sample"

    def __init__(self, *, annual_drift: float = 0.07, annual_vol: float = 0.2, start_price: float = 100.0):
        self.annual_drift = annual_drift
        self.annual_vol = annual_vol
        self.start_price = start_price

    def daily_closes(self, instrument: InstrumentRef, start: date, end: date) -> list[Close]:
        seed = int(hashlib.sha256(instrument.ticker.encode()).hexdigest()[:12], 16)
        rng = random.Random(seed)
        # Each ticker gets its own volatility around the configured level.
        vol = self.annual_vol * (0.6 + 0.8 * rng.random()) / math.sqrt(252)
        drift = self.annual_drift / 252 - 0.5 * vol * vol
        # Walk from a fixed origin so any date range gives the same price for the same date.
        origin = date(2000, 1, 3)
        price = self.start_price * (0.5 + rng.random())
        out: list[Close] = []
        for d in trading_days(instrument.exchange_calendar, origin, end):
            price *= math.exp(drift + vol * rng.gauss(0, 1))
            if d >= start:
                out.append(Close(d, Decimal(f"{price:.4f}"), instrument.currency))
        return out
