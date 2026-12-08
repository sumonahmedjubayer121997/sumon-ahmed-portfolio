"""Trading days are not calendar days.

Annualised volatility uses 252 trading days. Daily returns taken across weekends and holidays would be zero
on roughly 40% of days, diluting volatility by about 20% while still looking plausible. Every date the
collector expects a price for comes from the instrument's exchange calendar.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
from functools import cache

import exchange_calendars as xcals
import pandas as pd


def symbol_and_calendar(broker_ticker: str, currency: str) -> tuple[str, str | None]:
    """Our ticker and its exchange calendar, from the broker's symbology.

    Trading 212 writes US listings as AAPL_US_EQ and London listings with a lowercase "l" before _EQ
    (VUSAl_EQ). London tickers get a ".L" suffix so the same root on two exchanges cannot collide. Anything
    else keeps the broker ticker and takes its calendar from the currency; check such instruments by hand.
    """
    if broker_ticker.endswith("_US_EQ"):
        return broker_ticker.removesuffix("_US_EQ"), "XNYS"
    if broker_ticker.endswith("l_EQ"):
        return broker_ticker.removesuffix("l_EQ") + ".L", "XLON"
    by_currency = {"USD": "XNYS", "GBP": "XLON", "GBX": "XLON", "EUR": "XETR"}
    return broker_ticker, by_currency.get(currency.upper())


@cache
def _calendar(code: str) -> xcals.ExchangeCalendar:
    return xcals.get_calendar(code)


def trading_days(calendar: str | None, start: date, end: date) -> list[date]:
    """Sessions between start and end inclusive. Without a calendar, weekdays (and a warning upstream)."""
    if end < start:
        return []
    if calendar is None:
        days = (start + timedelta(n) for n in range((end - start).days + 1))
        return [d for d in days if d.weekday() < 5]
    cal = _calendar(calendar)
    lo = max(start, cal.first_session.date())
    hi = min(end, cal.last_session.date())
    if hi < lo:
        return []
    return [ts.date() for ts in cal.sessions_in_range(pd.Timestamp(lo), pd.Timestamp(hi))]


def last_completed_session(calendar: str | None, now: datetime) -> date:
    """The most recent session whose close has already happened at `now` (an aware datetime)."""
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware")
    if calendar is None:
        d = now.date() - timedelta(days=1)
        while d.weekday() >= 5:
            d -= timedelta(days=1)
        return d
    cal = _calendar(calendar)
    ts = pd.Timestamp(now).tz_convert("UTC")
    if cal.is_open_on_minute(ts):
        # Mid-session: today's close has not happened yet, so the last complete one is the session before.
        return cal.previous_session(cal.minute_to_session(ts)).date()
    # Market shut: the most recent session that has closed.
    return cal.minute_to_past_session(ts).date()
