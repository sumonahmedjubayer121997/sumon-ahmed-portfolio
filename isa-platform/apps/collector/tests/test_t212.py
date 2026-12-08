from decimal import Decimal

import httpx
import pytest
from pydantic import ValidationError

from collector.http import parse_json
from collector.t212 import T212Client, auth_header, parse_cash, parse_positions

POSITIONS = """[
  {"ticker": "AAPL_US_EQ", "quantity": 3.51234567, "averagePrice": 187.12, "currentPrice": 293.1,
   "ppl": 371.2, "fxPpl": -4.1, "initialFillDate": "2024-03-01T14:30:00.000+02:00", "someNewField": {"x": 1}}
]"""


def test_parses_positions_to_decimal_without_float_error():
    [p] = parse_positions(parse_json(POSITIONS))
    assert p.ticker == "AAPL_US_EQ"
    assert p.quantity == Decimal("3.51234567")
    assert p.current_price == Decimal("293.1")  # Decimal(293.1) from a float would be 293.1000000000000227...


def test_empty_response_is_zero_positions():
    assert parse_positions([]) == []


def test_missing_required_field_fails_loudly():
    with pytest.raises(ValidationError):
        parse_positions([{"ticker": "AAPL_US_EQ", "quantity": 1, "currentPrice": 2}])


@pytest.mark.parametrize("bad", ['"abc"', '"NaN"', '"Infinity"', "-1"])
def test_malformed_number_is_rejected_not_coerced(bad):
    payload = parse_json(f'[{{"ticker": "X_US_EQ", "quantity": {bad}, "averagePrice": 1, "currentPrice": 1}}]')
    with pytest.raises(ValidationError):
        parse_positions(payload)


def test_wrong_shape_is_rejected():
    with pytest.raises(ValueError, match="expected a list"):
        parse_positions({"items": []})


def test_cash_optional_fields():
    cash = parse_cash(parse_json('{"free": 1250.5, "total": 99000.1}'))
    assert cash.free == Decimal("1250.5")
    assert cash.invested is None


def test_auth_header_is_basic_key_and_secret():
    assert auth_header("key", "secret") == "Basic a2V5OnNlY3JldA=="
    assert auth_header("legacy-key", None) == "legacy-key"


def test_client_only_sends_get_requests_with_auth():
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, text=POSITIONS)

    client = T212Client("key", "secret", "demo", client=httpx.Client(transport=httpx.MockTransport(handler)))
    assert len(client.positions()) == 1
    assert seen[0].method == "GET"
    assert seen[0].url.host == "demo.trading212.com"
    assert seen[0].headers["Authorization"] == "Basic a2V5OnNlY3JldA=="
