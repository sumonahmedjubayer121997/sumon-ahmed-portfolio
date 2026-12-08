from __future__ import annotations

import os
import secrets
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import psycopg
import pytest

MIGRATIONS = Path(__file__).resolve().parents[3] / "db" / "migrations"
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")

if not TEST_DATABASE_URL and os.environ.get("REQUIRE_DB_TESTS") == "1":
    raise RuntimeError("REQUIRE_DB_TESTS=1 but TEST_DATABASE_URL is not set")


@pytest.fixture
def conn() -> Iterator[psycopg.Connection]:
    """A fresh database with every migration applied, dropped afterwards. Mirrors packages/db/src/testing.ts."""
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL is not set")
    name = f"isa_pytest_{secrets.token_hex(6)}"
    with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as admin:
        admin.execute(f"create database {name}")
    parts = urlsplit(TEST_DATABASE_URL)
    url = urlunsplit(parts._replace(path=f"/{name}"))
    try:
        with psycopg.connect(url, autocommit=True) as c:
            for f in sorted(MIGRATIONS.glob("[0-9][0-9][0-9][0-9]_*.sql")):
                if not f.name.endswith(".down.sql"):
                    c.execute(f.read_text())
            yield c
    finally:
        with psycopg.connect(TEST_DATABASE_URL, autocommit=True) as admin:
            admin.execute(f"drop database if exists {name} with (force)")
