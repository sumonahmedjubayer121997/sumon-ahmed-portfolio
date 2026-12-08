import json

from collector.monitoring import log, redact, scrub_event

KEY, SECRET, BOT = "t212-live-key-abc123", "t212-secret-xyz789", "123456:telegram-bot-token"


def test_logs_are_one_json_object_per_line(capsys):
    log("collect.symbol", ticker="AAPL", rows=1, ms=142)
    line = capsys.readouterr().out.strip()
    record = json.loads(line)
    assert record["event"] == "collect.symbol" and record["ticker"] == "AAPL" and record["rows"] == 1
    assert "\n" not in line


def test_scrubs_headers_cookies_user_frame_variables_and_every_secret_value():
    event = {
        "request": {"headers": {"Authorization": f"Basic {KEY}", "User-Agent": "x"}, "cookies": "s=1", "data": "{}"},
        "user": {"ip_address": "203.0.113.7"},
        "exception": {
            "values": [
                {
                    "value": f"401 unauthorised for key {KEY}",
                    "stacktrace": {"frames": [{"function": "positions", "vars": {"api_key": KEY, "x": 1}}]},
                }
            ]
        },
        "extra": {"telegram_token": BOT, "detail": f"secret was {SECRET}", "ticker": "SGLB.L"},
        "breadcrumbs": {"values": [{"message": f"GET with {SECRET}", "data": {"auth": "x"}}]},
    }
    out = scrub_event(event, [KEY, SECRET, BOT])
    text = json.dumps(out)
    for s in (KEY, SECRET, BOT, "203.0.113.7", "s=1"):
        assert s not in text
    assert out["request"]["headers"] == {"User-Agent": "x"}
    assert "vars" not in out["exception"]["values"][0]["stacktrace"]["frames"][0]
    assert out["extra"]["ticker"] == "SGLB.L"
    assert out["extra"]["telegram_token"] == "[redacted]"


def test_redact_leaves_ordinary_values_alone():
    assert redact({"ticker": "AAPL", "rows": 3}, [KEY]) == {"ticker": "AAPL", "rows": 3}
