"""Environment, parsed once at startup so a missing variable fails immediately and readably."""

from __future__ import annotations

import os
import subprocess
from dataclasses import dataclass
from pathlib import Path


class ConfigError(Exception):
    pass


@dataclass(frozen=True)
class Settings:
    database_url: str
    t212_api_key: str | None
    t212_api_secret: str | None
    t212_env: str
    price_provider: str | None
    code_version: str
    capture_raw: bool
    # Error tracking, off unless set (guide chapter 32).
    sentry_dsn: str | None = None
    # Notifications (D-010): both or neither. Off until set; the outbox keeps every alert meanwhile.
    telegram_bot_token: str | None = None
    telegram_chat_id: str | None = None

    @property
    def secrets(self) -> list[str]:
        """Every credential this process holds, for scrubbing from logs, errors and reports."""
        return [s for s in (self.t212_api_key, self.t212_api_secret, self.telegram_bot_token, self.sentry_dsn) if s]

    def require_broker(self) -> None:
        if not self.t212_api_key:
            raise ConfigError("T212_API_KEY is required to collect positions (a read-only key; see .env.example)")


def _code_version() -> str:
    sha = os.environ.get("GITHUB_SHA")
    if sha:
        return sha[:12]
    try:
        out = subprocess.run(["git", "rev-parse", "--short=12", "HEAD"], capture_output=True, text=True, check=True)
        return out.stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return "local"


def read_dotenv(path: Path) -> dict[str, str]:
    """KEY=VALUE lines from a .env file; comments and blank lines ignored. Never committed (see .gitignore)."""
    values: dict[str, str] = {}
    if not path.is_file():
        return values
    for line in path.read_text().splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        values[key.strip()] = value.strip().strip('"').strip("'")
    return values


# isa-platform/.env: collector/config.py -> collector -> apps/collector -> apps -> isa-platform.
DOTENV = Path(__file__).resolve().parents[3] / ".env"


def load_settings(env: dict[str, str] | None = None) -> Settings:
    # Real environment variables win over .env, so CI secrets are never shadowed by a local file.
    source = env if env is not None else {**read_dotenv(DOTENV), **os.environ}
    e = {k: v for k, v in source.items() if v != ""}
    problems: list[str] = []
    database_url = e.get("DATABASE_URL", "")
    if not database_url.startswith(("postgres://", "postgresql://")):
        problems.append("DATABASE_URL must be a postgres:// URL")
    t212_env = e.get("T212_ENV", "live")
    if t212_env not in ("live", "demo"):
        problems.append("T212_ENV must be 'live' or 'demo'")
    if problems:
        raise ConfigError("Invalid environment:\n  " + "\n  ".join(problems))
    return Settings(
        database_url=database_url,
        t212_api_key=e.get("T212_API_KEY"),
        t212_api_secret=e.get("T212_API_SECRET"),
        t212_env=t212_env,
        price_provider=e.get("PRICE_PROVIDER"),
        code_version=e.get("CODE_VERSION") or _code_version(),
        # Keep raw payloads for the first months: the only accurate record of what a beta API sent.
        capture_raw=e.get("CAPTURE_RAW_PAYLOADS", "1") == "1",
        sentry_dsn=e.get("SENTRY_DSN"),
        telegram_bot_token=e.get("TELEGRAM_BOT_TOKEN"),
        telegram_chat_id=e.get("TELEGRAM_CHAT_ID"),
    )
