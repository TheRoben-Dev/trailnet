from __future__ import annotations

import os
import time
from collections.abc import Iterator
from dataclasses import replace
from pathlib import Path
from typing import Any

import httpx
import pytest
from starlette.testclient import TestClient

from trailnet import app as app_module
from trailnet import steam
from trailnet.config import Config
from trailnet.games import AccountError, AccountResult, load_games
from trailnet.sync import publish

HEAD = {"X-TrailNet": "1"}
PROFILE = (Path(__file__).parent / "fixtures/steam-made-up.xml").read_text("utf-8")
P, D = "c" * 32, "d" * 32


@pytest.fixture
def client(config: Config) -> Iterator[TestClient]:
    publish(config)
    with TestClient(app_module.create_app(config), base_url="http://trailnet.test") as client:
        yield client


def save(client: TestClient) -> None:
    assert client.post("/api/profiles", json={"id": P, "name": " Robin "}, headers=HEAD).status_code == 200


def test_profiles_and_facts_round_trip(client: TestClient) -> None:
    save(client)
    now = int(time.time() * 1000)
    edit = {"game": "lanternfall", "key": "q/arrive", "value": True, "editedAt": now, "device": D}
    first = client.post(f"/api/profiles/{P}/exchange", json={"now": now, "since": 0, "facts": [edit]}, headers=HEAD).json()
    assert [(f["key"], f["value"]) for f in first["facts"]] == [("q/arrive", True)]
    assert client.get("/api/profiles").json()["profiles"][0]["name"] == "Robin"


@pytest.mark.parametrize("change", [
    {"key": "no spaces"}, {"key": "x" * 121}, {"game": "../x"}, {"value": {"a": 1}}, {"value": "x" * 2001}, {"device": "x"},
    {"editedAt": "now"}, {"editedAt": True},
])
def test_bad_facts_are_refused(client: TestClient, change: dict[str, Any]) -> None:
    save(client)
    edit = {"game": "lanternfall", "key": "k", "value": 1, "editedAt": 1, "device": D, **change}
    assert client.post(f"/api/profiles/{P}/exchange", json={"now": 1, "since": 0, "facts": [edit]}, headers=HEAD).status_code == 400


@pytest.mark.parametrize("headers", [
    {}, {**HEAD, "Origin": "https://evil.example"}, {**HEAD, "Sec-Fetch-Site": "cross-site"}, {**HEAD, "Origin": "null"},
])
def test_writes_from_other_sites_are_refused(client: TestClient, config: Config, headers: dict[str, str]) -> None:
    for path in ("/api/updates/update", "/api/updates/check", "/api/profiles"):
        assert client.post(path, json={"id": P, "name": "x"}, headers=headers).status_code == 403
    assert not (config.control / "request-update").exists()


def test_update_buttons_only_write_fixed_requests(client: TestClient, config: Config) -> None:
    assert client.post("/api/updates/update", json={"cmd": "rm -rf /"}, headers=HEAD).status_code == 202
    assert (config.control / "request-update").read_bytes() == b""
    assert client.post("/api/updates/..%2Fevil", headers=HEAD).status_code in {404, 405}
    assert client.post("/api/updates/anything", headers=HEAD).status_code == 404
    assert client.get("/api/updates").json()["pending"] == ["update"]
    client.post("/api/updates/auto", json={"enabled": False}, headers=HEAD)
    assert client.get("/api/updates").json()["auto"] is False


def test_writes_wait_while_an_update_runs(client: TestClient, config: Config) -> None:
    save(client)
    config.status.mkdir(parents=True, exist_ok=True)
    (config.status / "maintenance").touch()
    reply = client.post(f"/api/profiles/{P}/exchange", json={"now": 1, "since": 0, "facts": []}, headers=HEAD)
    assert reply.status_code == 503 and reply.json()["retryAfter"] == 5
    assert client.get("/api/profiles").status_code == 200


@pytest.mark.parametrize("path", [
    "/data/assets/..%2f..%2fdb%2ftrailnet.sqlite3", "/..%2f..%2fstate%2fdb%2ftrailnet.sqlite3", "/data/lanternfall/..%2f..%2f/index.json",
])
def test_no_path_leaves_its_directory(client: TestClient, path: str) -> None:
    reply = client.get(path)
    assert reply.status_code == 404 or "TrailNet" in reply.text
    assert b"SQLite" not in reply.content


@pytest.mark.parametrize(("accept", "encoding"), [("gzip, br", "gzip"), ("identity", None)])
def test_large_texts_are_sent_packed(client: TestClient, accept: str, encoding: str | None) -> None:
    version = client.get("/data/index.json").json()["games"]["lanternfall"]["texts"]
    reply = client.get(f"/data/lanternfall/{version}/texts.json", headers={"Accept-Encoding": accept})
    assert reply.headers.get("content-encoding") == encoding and reply.headers["vary"] == "Accept-Encoding"
    assert len(reply.json()) == 3


@pytest.mark.parametrize(("accept", "encoding"), [("gzip, br", "gzip"), ("identity", None)])
def test_the_app_and_its_data_are_sent_packed(client: TestClient, config: Config, accept: str, encoding: str | None) -> None:
    script = config.static / "assets/app-1.js"
    script.write_text("let first;")
    version = client.get("/data/index.json").json()["games"]["lanternfall"]["version"]
    for path, kind in [("/", "text/html"), ("/assets/app-1.js", "text/javascript"), (f"/data/lanternfall/{version}/guides.json", "application/json")]:
        reply = client.get(path, headers={"Accept-Encoding": accept})
        assert reply.headers.get("content-encoding") == encoding and reply.headers["vary"] == "Accept-Encoding"
        assert reply.headers["content-type"].startswith(kind)
    # A changed file is never answered from memory.
    script.write_text("let second;")
    os.utime(script, (1, 1))
    assert client.get("/assets/app-1.js", headers={"Accept-Encoding": accept}).text == "let second;"


def test_pages_carry_the_security_headers(client: TestClient) -> None:
    reply = client.get("/lanternfall/guides/guide-001")
    assert reply.status_code == 200 and "<title>TrailNet</title>" in reply.text
    assert "default-src 'self'" in reply.headers["content-security-policy"]
    assert "frame-src https://www.youtube-nocookie.com;" in reply.headers["content-security-policy"]
    assert reply.headers["cache-control"] == "no-cache"


def test_health_reports_missing_data_and_update_errors(client: TestClient, config: Config) -> None:
    assert client.get("/health").json()["status"] == "ok"
    config.status.mkdir(parents=True, exist_ok=True)
    (config.status / "updater.json").write_text('{"lastError": "Rolled back 9.9.9", "lastCheck": "2026-01-01T00:00:00Z"}')
    value = client.get("/health").json()
    assert value["status"] == "degraded" and value["problems"] == ["updates: Rolled back 9.9.9"]


class Upstream:
    def __init__(self) -> None:
        self.calls = 0
        self.error: AccountError | None = None

    async def __call__(self, _: httpx.AsyncClient, account: str) -> AccountResult:
        self.calls += 1
        if self.error:
            raise self.error
        return AccountResult({"uid": account, "n": self.calls}, 300)


@pytest.fixture
def upstream(config: Config, monkeypatch: pytest.MonkeyPatch) -> Upstream:
    fake = Upstream()
    games = [replace(g, server=replace(g.server, account=fake, account_id=r"[0-9]{3}")) for g in load_games(config.games)]
    monkeypatch.setattr(app_module, "load_games", lambda _: games)
    return fake


def test_account_lookups_are_cached_validated_and_limited(upstream: Upstream, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    def get(account: str) -> httpx.Response:
        return client.get(f"/api/games/lanternfall/account/{account}")

    assert get("12x").status_code == 400 and upstream.calls == 0
    assert get("111").json()["n"] == 1
    assert get("111").json()["n"] == 1 and upstream.calls == 1
    clock = [time.time() + 301]
    monkeypatch.setattr(app_module.time, "time", lambda: clock[0])
    upstream.error = AccountError("rate_limited", 429, 120)
    stale = get("111").json()
    assert stale["stale"] is True and stale["n"] == 1 and upstream.calls == 2
    # The limit covers every account, and nothing is sent until it has passed.
    assert get("222").status_code == 429 and get("222").json()["retryAfter"] > 100 and upstream.calls == 2
    clock[0] += 121
    upstream.error = None
    assert get("222").json()["uid"] == "222" and upstream.calls == 3


def test_not_found_is_remembered(upstream: Upstream, client: TestClient) -> None:
    upstream.error = AccountError("not_found", 404, 300)
    for _ in range(3):
        assert client.get("/api/games/lanternfall/account/404").json()["error"] == "not_found"
    assert upstream.calls == 1
    assert client.get("/api/games/nothing/account/1").status_code == 404


def test_live_data_is_shared_and_has_its_own_limit(config: Config, upstream: Upstream, client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    assert client.get("/api/games/lanternfall/live").status_code == 404 and client.get("/api/games/nothing/live").status_code == 404
    news = Upstream()
    games = [replace(g, server=replace(g.server, account=upstream, live=lambda c: news(c, "all"))) for g in load_games(config.games)]
    monkeypatch.setattr(app_module, "load_games", lambda _: games)
    with TestClient(app_module.create_app(config)) as client:
        upstream.error = AccountError("rate_limited", 429, 300)
        assert client.get("/api/games/lanternfall/account/111").status_code == 429
        assert [client.get("/api/games/lanternfall/live").json()["n"] for _ in range(2)] == [1, 1]
        later = time.time() + 301
        monkeypatch.setattr(app_module.time, "time", lambda: later)
        news.error = AccountError("unavailable", 502, 60)
        answer = client.get("/api/games/lanternfall/live").json()
        assert answer["stale"] is True and answer["n"] == 1


def test_the_steam_answer_is_cached_per_game_and_the_limit_covers_all(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    asked: list[tuple[int, str]] = []

    async def get(_: httpx.AsyncClient, app: int, who: str) -> str:
        asked.append((app, who))
        if who == "busy":
            raise AccountError("rate_limited", 429, 300)
        return PROFILE

    monkeypatch.setattr(steam, "get", get)

    def ask(who: str) -> httpx.Response:
        return client.get(f"/api/games/lanternfall/steam/{who}")

    first = ask("Made-Up")
    assert first.status_code == 200 and first.json()["achievements"]["achievement1"] == "2023-11-15" and first.json()["stale"] is False
    assert ask("made-up").status_code == 200 and asked == [(480, "Made-Up")]
    assert ask("busy").status_code == 429 and ask("someone").status_code == 429 and len(asked) == 2
    assert ask("a%20b").status_code == 400 and client.get("/api/games/nothing/steam/abc").status_code == 404


def test_a_service_key_is_kept_and_never_shown(config: Config, monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[str] = []

    async def lookup(_: httpx.AsyncClient, account: str, key: str) -> AccountResult:
        seen.append(key)
        if key == "wrong-key":
            raise AccountError("bad_key", 409, 60)
        return AccountResult({"name": account}, 300)

    async def live(client: httpx.AsyncClient, key: str) -> AccountResult:
        return await lookup(client, "all", key)

    games = [replace(g, server=replace(g.server, account=lookup, account_id=r".+", account_key=True, live=live)) for g in load_games(config.games)]
    monkeypatch.setattr(app_module, "load_games", lambda _: games)
    publish(config, games)
    with TestClient(app_module.create_app(config), base_url="http://trailnet.test") as client:
        def save(key: object) -> httpx.Response:
            return client.post("/api/games/lanternfall/key", json={"key": key}, headers={"X-TrailNet": "1"})

        def get() -> httpx.Response:
            return client.get("/api/games/lanternfall/account/me")

        def week() -> httpx.Response:
            return client.get("/api/games/lanternfall/live")

        assert get().json()["error"] == week().json()["error"] == "no_key" and seen == []
        assert save("no spaces allowed").status_code == save(5).status_code == 400
        assert save("wrong-key").json() == {} and get().json()["error"] == week().json()["error"] == "bad_key"
        # A new key is tried at once, although the last try failed a moment ago.
        assert save("right-key").status_code == 200 and get().json()["name"] == "me" and week().json()["name"] == "all"
        assert "right-key" not in get().text and client.get("/api/games/lanternfall/key").status_code == 404
        assert client.post("/api/games/nothing/key", json={"key": "right-key"}, headers={"X-TrailNet": "1"}).status_code == 404
