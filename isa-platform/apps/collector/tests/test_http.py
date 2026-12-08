import httpx
import pytest

from collector.http import UpstreamError, get_json


def client_returning(*responses: httpx.Response) -> httpx.Client:
    queue = list(responses)
    return httpx.Client(transport=httpx.MockTransport(lambda _: queue.pop(0)))


def test_rate_limited_backs_off_using_retry_after_then_succeeds():
    sleeps: list[float] = []
    c = client_returning(
        httpx.Response(429, headers={"retry-after": "7"}),
        httpx.Response(200, text='{"ok": true}'),
    )
    assert get_json(c, "https://example.test/x", sleep=sleeps.append) == {"ok": True}
    assert sleeps == [7.0]


def test_gives_up_after_the_last_attempt_with_a_readable_reason():
    c = client_returning(*[httpx.Response(429) for _ in range(4)])
    with pytest.raises(UpstreamError, match="gave up after 4 attempts \\(rate limited"):
        get_json(c, "https://example.test/x", sleep=lambda _: None)


def test_unauthorised_fails_fast_without_retrying():
    calls = []

    def handler(request):
        calls.append(request)
        return httpx.Response(401)

    c = httpx.Client(transport=httpx.MockTransport(handler))
    with pytest.raises(UpstreamError, match="401 unauthorised"):
        get_json(c, "https://example.test/x?api_key=SECRET", sleep=lambda _: None)
    assert len(calls) == 1


def test_error_messages_never_include_the_query_string():
    c = client_returning(httpx.Response(404))
    with pytest.raises(UpstreamError) as exc:
        get_json(c, "https://example.test/x?api_key=SECRET")
    assert "SECRET" not in str(exc.value)
