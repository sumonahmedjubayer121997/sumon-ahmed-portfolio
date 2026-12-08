"""Structured logs and error tracking for the scheduled jobs (guide chapters 30 and 32).

Logs are one JSON object per line on stdout: greppable in the Actions log, with the ingest_runs table as the
durable summary. Error tracking is off unless SENTRY_DSN is set; when on, every event is scrubbed before it
leaves the process, and local variables are never captured, because a stack frame in the broker client holds the
API key.
"""

from __future__ import annotations

import json
import re
import sys
import time
from typing import Any

SENSITIVE_KEY = re.compile(r"token|key|secret|auth|password|passwd|cookie|session|dsn|credential", re.I)
REDACTED = "[redacted]"


def log(event: str, **fields: Any) -> None:
    """One JSON line: {"ts": ..., "event": "collect.done", ...}. Values that are not JSON become strings."""
    print(json.dumps({"ts": round(time.time(), 3), "event": event, **fields}, default=str), flush=True)


def redact(value: Any, secrets: list[str], depth: int = 0) -> Any:
    """Redacts sensitive keys at any depth, and any known secret value inside any string."""
    if depth > 10:
        return value
    if isinstance(value, str):
        for s in secrets:
            if s and s in value:
                value = value.replace(s, REDACTED)
        return value
    if isinstance(value, dict):
        return {
            k: REDACTED if isinstance(k, str) and SENSITIVE_KEY.search(k) else redact(v, secrets, depth + 1)
            for k, v in value.items()
        }
    if isinstance(value, list | tuple):
        return [redact(v, secrets, depth + 1) for v in value]
    return value


def scrub_event(event: dict[str, Any], secrets: list[str]) -> dict[str, Any]:
    """Sentry's before_send: no request headers or cookies, no user, no frame variables, no secrets anywhere."""
    event = dict(event)
    request = event.get("request")
    if isinstance(request, dict):
        headers = request.get("headers") or {}
        event["request"] = {
            **{k: v for k, v in request.items() if k not in ("cookies", "data", "headers")},
            "headers": {k: v for k, v in headers.items() if k.lower() not in ("authorization", "cookie")},
        }
    event.pop("user", None)
    for exc in (event.get("exception") or {}).get("values") or []:
        for frame in (exc.get("stacktrace") or {}).get("frames") or []:
            frame.pop("vars", None)
    return redact(event, secrets)


def init_error_tracking(dsn: str | None, secrets: list[str], release: str) -> bool:
    if not dsn:
        return False
    import sentry_sdk

    sentry_sdk.init(
        dsn=dsn,
        release=release,
        sample_rate=1.0,  # one user: keep every event
        traces_sample_rate=0.0,
        send_default_pii=False,
        include_local_variables=False,
        before_send=lambda event, hint: scrub_event(event, secrets),
    )
    return True


def report(exc: BaseException) -> None:
    """Sends an exception if error tracking is on; otherwise does nothing."""
    if "sentry_sdk" in sys.modules:
        import sentry_sdk

        sentry_sdk.capture_exception(exc)
