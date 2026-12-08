from datetime import UTC, date, datetime

from collector.calendar import last_completed_session, symbol_and_calendar, trading_days


def test_symbology():
    assert symbol_and_calendar("AAPL_US_EQ", "USD") == ("AAPL", "XNYS")
    assert symbol_and_calendar("VUSAl_EQ", "GBX") == ("VUSA.L", "XLON")
    assert symbol_and_calendar("SAPd_EQ", "EUR") == ("SAPd_EQ", "XETR")


def test_london_christmas_is_not_a_trading_day():
    days = trading_days("XLON", date(2026, 12, 23), date(2026, 12, 30))
    assert date(2026, 12, 25) not in days
    assert date(2026, 12, 28) not in days  # Boxing Day substitute holiday
    assert date(2026, 12, 29) in days


def test_a_year_of_sessions_is_about_252_not_365():
    assert 248 <= len(trading_days("XNYS", date(2025, 1, 1), date(2025, 12, 31))) <= 253


def test_last_completed_session_waits_for_the_close():
    mid_session = datetime(2026, 12, 8, 15, 0, tzinfo=UTC)  # London open, New York open
    after_london = datetime(2026, 12, 8, 17, 0, tzinfo=UTC)  # London closed 16:30 UTC
    after_ny = datetime(2026, 12, 8, 22, 37, tzinfo=UTC)  # New York closed 21:00 UTC
    assert last_completed_session("XLON", mid_session) == date(2026, 12, 7)
    assert last_completed_session("XLON", after_london) == date(2026, 12, 8)
    assert last_completed_session("XNYS", after_london) == date(2026, 12, 7)
    assert last_completed_session("XNYS", after_ny) == date(2026, 12, 8)


def test_weekend_points_at_friday():
    assert last_completed_session("XNYS", datetime(2026, 12, 13, 12, 0, tzinfo=UTC)) == date(2026, 12, 11)
