"""Trading 212 public API (beta), read-only use.

The API is in beta: field names, nesting and types can change without notice. Every payload is parsed once,
here, at the boundary. Extra fields are ignored so a new field cannot break the job; a missing required field
fails loudly. The raw payload is stored too (raw_payloads), so when a number looks wrong you can see exactly
what arrived.

Endpoints and field names below follow the public documentation as understood when this was written and must
be confirmed against the first real response (see docs/DECISIONS.md D-011). Only GET requests exist in this
module: the system cannot place an order.
"""

from __future__ import annotations

import base64
from decimal import Decimal
from typing import Any

import httpx
from pydantic import BaseModel, ConfigDict, Field

from .http import get_json

BASE_URLS = {
    "live": "https://live.trading212.com/api/v0",
    "demo": "https://demo.trading212.com/api/v0",
}
POSITIONS = "/equity/portfolio"
CASH = "/equity/account/cash"
INSTRUMENTS = "/equity/metadata/instruments"

_strict_decimal = {"allow_inf_nan": False}


class _Model(BaseModel):
    model_config = ConfigDict(extra="ignore", populate_by_name=True, frozen=True)


class BrokerPosition(_Model):
    ticker: str = Field(min_length=1)
    quantity: Decimal = Field(ge=0, **_strict_decimal)
    average_price: Decimal = Field(alias="averagePrice", ge=0, **_strict_decimal)
    current_price: Decimal = Field(alias="currentPrice", ge=0, **_strict_decimal)


class BrokerCash(_Model):
    free: Decimal = Field(**_strict_decimal)
    invested: Decimal | None = Field(default=None, **_strict_decimal)
    total: Decimal | None = Field(default=None, **_strict_decimal)


class BrokerInstrument(_Model):
    ticker: str = Field(min_length=1)
    name: str = Field(min_length=1)
    isin: str | None = None
    currency: str = Field(alias="currencyCode", min_length=3, max_length=3)
    type: str | None = None
    short_name: str | None = Field(default=None, alias="shortName")


def parse_positions(payload: Any) -> list[BrokerPosition]:
    if not isinstance(payload, list):
        raise ValueError(f"positions: expected a list, got {type(payload).__name__}")
    return [BrokerPosition.model_validate(row) for row in payload]


def parse_cash(payload: Any) -> BrokerCash:
    if not isinstance(payload, dict):
        raise ValueError(f"cash: expected an object, got {type(payload).__name__}")
    return BrokerCash.model_validate(payload)


def parse_instruments(payload: Any) -> list[BrokerInstrument]:
    if not isinstance(payload, list):
        raise ValueError(f"instruments: expected a list, got {type(payload).__name__}")
    return [BrokerInstrument.model_validate(row) for row in payload]


def auth_header(api_key: str, api_secret: str | None) -> str:
    """HTTP Basic with the key as username and the secret as password; a key issued without a secret is sent as is."""
    if not api_secret:
        return api_key
    return "Basic " + base64.b64encode(f"{api_key}:{api_secret}".encode()).decode()


class T212Client:
    def __init__(self, api_key: str, api_secret: str | None, env: str = "live", *, client: httpx.Client | None = None):
        self.base = BASE_URLS[env]
        self._client = client or httpx.Client(timeout=30.0)
        self._client.headers["Authorization"] = auth_header(api_key, api_secret)
        self.last_payloads: dict[str, Any] = {}

    def _get(self, path: str) -> Any:
        payload = get_json(self._client, self.base + path)
        self.last_payloads[path] = payload
        return payload

    def positions(self) -> list[BrokerPosition]:
        return parse_positions(self._get(POSITIONS))

    def cash(self) -> BrokerCash:
        return parse_cash(self._get(CASH))

    def instruments(self, tickers: set[str]) -> list[BrokerInstrument]:
        """Metadata for the given broker tickers. The endpoint returns every instrument; only ours are kept."""
        payload = self._get(INSTRUMENTS)
        if not isinstance(payload, list):
            raise ValueError(f"instruments: expected a list, got {type(payload).__name__}")
        mine = [row for row in payload if isinstance(row, dict) and row.get("ticker") in tickers]
        self.last_payloads[INSTRUMENTS] = mine  # the full list is thousands of rows; keep only what we used
        return parse_instruments(mine)

    def close(self) -> None:
        self._client.close()
