"""HTTP with backoff that does not hammer a failing service, and JSON parsed straight to Decimal."""

from __future__ import annotations

import json
import time
from collections.abc import Callable
from decimal import Decimal
from typing import Any

import httpx


class UpstreamError(Exception):
    """A source refused or failed. The message is safe to store in ingest_runs: it never contains credentials."""


def parse_json(text: str) -> Any:
    # Numbers become Decimal, never float: binary floating point would add error before the data even lands.
    return json.loads(text, parse_float=Decimal)


def get_json(
    client: httpx.Client,
    url: str,
    *,
    params: dict[str, str] | None = None,
    tries: int = 4,
    sleep: Callable[[float], None] = time.sleep,
) -> Any:
    """GET a JSON document. Honours Retry-After on 429; retries 5xx with exponential backoff; fails fast on 4xx."""
    delay = 1.0
    last = ""
    for _ in range(tries):
        try:
            r = client.get(url, params=params)
        except httpx.TransportError as exc:
            last = f"network error: {type(exc).__name__}"
            sleep(delay)
            delay *= 2
            continue
        if r.status_code == 429:
            # A service that says when to come back has given better information than our own guess.
            retry_after = r.headers.get("retry-after")
            try:
                wait = float(retry_after) if retry_after is not None else delay
            except ValueError:
                wait = delay
            last = "rate limited (429)"
            sleep(wait)
            delay *= 2
            continue
        if r.status_code >= 500:
            last = f"server error ({r.status_code})"
            sleep(delay)
            delay *= 2
            continue
        if r.status_code in (401, 403):
            raise UpstreamError(f"{_path(url)}: {r.status_code} unauthorised. Check the API key and its permissions.")
        if r.status_code >= 400:
            raise UpstreamError(f"{_path(url)}: HTTP {r.status_code}")
        try:
            return parse_json(r.text)
        except ValueError as exc:
            raise UpstreamError(f"{_path(url)}: response was not valid JSON") from exc
    raise UpstreamError(f"{_path(url)}: gave up after {tries} attempts ({last})")


def _path(url: str) -> str:
    # Hosts and paths only; query strings can carry keys for some providers.
    return httpx.URL(url).copy_with(query=None).__str__()
