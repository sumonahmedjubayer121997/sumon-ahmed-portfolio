import pytest

from collector import config
from collector.config import ConfigError, load_settings, read_dotenv


def test_reads_a_dotenv_file_ignoring_comments_and_quotes(tmp_path):
    f = tmp_path / ".env"
    f.write_text('# comment\nDATABASE_URL="postgres://a/b"\n\nT212_ENV=demo\nBROKEN LINE\n')
    assert read_dotenv(f) == {"DATABASE_URL": "postgres://a/b", "T212_ENV": "demo"}


def test_real_environment_variables_win_over_the_file(tmp_path, monkeypatch):
    f = tmp_path / ".env"
    f.write_text("DATABASE_URL=postgres://from-file/db\nPRICE_PROVIDER=from-file\n")
    monkeypatch.setattr(config, "DOTENV", f)
    monkeypatch.setenv("DATABASE_URL", "postgres://from-env/db")
    monkeypatch.delenv("PRICE_PROVIDER", raising=False)
    s = load_settings()
    assert s.database_url == "postgres://from-env/db"
    assert s.price_provider == "from-file"


def test_missing_database_url_fails_with_a_readable_message():
    with pytest.raises(ConfigError, match="DATABASE_URL must be a postgres:// URL"):
        load_settings({"DATABASE_URL": ""})
