from __future__ import annotations

import asyncio
import json
import time
from collections.abc import Iterator
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import httpx
import pytest
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from starlette.testclient import TestClient

from trailnet import push
from trailnet.app import create_app
from trailnet.config import Config
from trailnet.db import Store
from trailnet.games import Player, Reminder, load_games
from trailnet.reminders import MAX_LINES, Reminders, last_round, message
from trailnet.sync import publish

P, Q, D = "c" * 32, "e" * 32, "d" * 32
# The example of RFC 8291, section 5.
THEIRS = push.Target(
    "https://fcm.googleapis.com/fcm/send/abc",
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg",
)
STOCKHOLM = ZoneInfo("Europe/Stockholm")


def test_encryption_matches_the_example_in_the_standard() -> None:
    out = push.encrypt(b"When I grow up, I want to be a watermelon", THEIRS, push.decode("DGv6ra1nlYgDCS1FRnbzlw"),
                       push.private("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
    assert push.encode(out) == (
        "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT"
        "pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN")


@pytest.mark.parametrize(("change", "good"), [
    ({}, True), ({"endpoint": "https://web.push.apple.com/abc"}, True), ({"endpoint": "https://updates.push.services.mozilla.com/wpush/v2/x"}, True),
    ({"endpoint": "http://fcm.googleapis.com/x"}, False), ({"endpoint": "https://127.0.0.1/x"}, False),
    ({"endpoint": "https://evilpush.apple.com/x"}, False), ({"endpoint": "https://fcm.googleapis.com@evil.example/x"}, False),
    ({"endpoint": "https://fcm.googleapis.com:8443/x"}, False), ({"endpoint": "https://fcm.googleapis.com.evil.example/x"}, False),
    ({"p256dh": "AAAA"}, False), ({"auth": "AAAA"}, False), ({"auth": "é"}, False),
])
def test_messages_only_go_to_known_push_services(change: dict[str, str], good: bool) -> None:
    assert push.valid_target(replace(THEIRS, **change)) is good


def test_the_server_identifies_itself_as_the_standard_asks() -> None:
    seen: list[httpx.Request] = []

    async def go() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda r: seen.append(r) or httpx.Response(201))) as client:
            sender = push.Sender(push.new_key(), client)
            await sender.send(THEIRS, {"title": "Secret event"}, 500)
            await sender.send(THEIRS, {"title": "Secret event"}, 500)

    asyncio.run(go())
    assert seen[0].headers["ttl"] == "500" and b"Secret" not in seen[0].content and seen[0].content != seen[1].content
    token, public = seen[0].headers["authorization"].removeprefix("vapid t=").split(", k=")
    assert token in seen[1].headers["authorization"]
    head, claims, signature = token.split(".")
    raw = push.decode(signature)
    ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), push.decode(public)).verify(
        encode_dss_signature(int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big")), f"{head}.{claims}".encode(), ec.ECDSA(hashes.SHA256()))
    value = json.loads(push.decode(claims))
    assert value["aud"] == "https://fcm.googleapis.com" and 0 < value["exp"] - time.time() < 86400


class Server:
    """Reminders for one profile on one device, with a clock and a push service that can be told what to do."""

    def __init__(self, config: Config, found: list[Reminder]):
        self.now = datetime(2027, 1, 10, 12, tzinfo=UTC)
        self.found, self.sent, self.status = found, [], 201
        games = {g.id: replace(g, server=replace(g.server, reminders=lambda _, __: self.found)) for g in load_games(config.games)}
        self.store = Store(config.db)
        self.store.save_profile(P, "Robin")
        self.store.save_device(THEIRS.endpoint, P, THEIRS.p256dh, THEIRS.auth, "Europe/Stockholm", int(self.now.timestamp()))
        self.sender = push.Sender(push.new_key(), httpx.AsyncClient())
        self.sender.send = self.send  # type: ignore[method-assign]
        self.reminders = Reminders(config, self.store, games, self.sender, lambda: self.now.timestamp())

    async def send(self, _: push.Target, value: dict[str, Any], ttl: int) -> None:
        if self.status == 410:
            raise push.Gone(410)
        if self.status != 201:
            raise push.PushError(self.status)
        self.sent.append({**value, "ttl": ttl})

    def set(self, game: str, **facts: Any) -> None:
        now = int(time.time() * 1000)
        self.store.exchange(P, 0, [{"game": game, "key": f"remind/{k}", "value": v, "editedAt": now, "device": D} for k, v in facts.items()])

    def at(self, day: int, hour: int, minute: int = 0) -> list[str]:
        """What arrives when the clock in Stockholm shows this."""
        self.now = datetime(2027, 1, day, hour, minute, tzinfo=STOCKHOLM).astimezone(UTC)
        before = len(self.sent)
        asyncio.run(self.reminders.run_due())
        return [m["title"] for m in self.sent[before:]]


def ends(name: str, day: int, hour: int = 12, kind: str = "events") -> Reminder:
    return Reminder(f"e/{name}", kind, name, "ends", datetime(2027, 1, day, hour, tzinfo=UTC), f"/lanternfall/{name}")


@pytest.fixture
def server(config: Config) -> Server:
    publish(config)
    return Server(config, [ends("Regatta", 14)])


def test_a_reminder_comes_once_at_the_chosen_hour_with_enough_notice(server: Server) -> None:
    assert server.at(10, 18) == []  # Four days left, and the next round is still in time.
    assert server.at(11, 17, 59) == []
    assert server.at(11, 18) == ["Regatta"]
    assert server.sent[0]["body"] == "Ends Thu 14 Jan at 13:00 · Lanternfall" and server.sent[0]["url"] == "/lanternfall/Regatta"
    assert server.at(11, 18, 1) == [] and server.at(12, 18) == [] and server.at(13, 18) == []


def test_choices_count_from_the_next_round(server: Server) -> None:
    server.set("core", hour=9, days=1)
    assert server.at(11, 18) == [] and server.at(12, 9) == []
    assert server.at(13, 9) == ["Regatta"]
    server.found = [ends("Fair", 16, kind="events"), ends("Reset", 16, kind="endgame")]
    server.set("lanternfall", events=False)
    assert server.at(15, 9) == ["Reset"]


def test_several_arrive_together_soonest_first(server: Server) -> None:
    server.found = [ends(f"Event {i}", 13, i) for i in range(12, 0, -1)]
    assert server.at(11, 18) == ["12 reminders"]
    lines = server.sent[0]["body"].split("\n")
    assert len(lines) == MAX_LINES and lines[0].startswith("Event 1 ends") and lines[-1] == "and 5 more"


def test_a_start_is_announced_the_day_before(server: Server) -> None:
    server.found = [replace(ends("Warp", 14), verb="starts", starts=True)]
    assert server.at(12, 18) == []
    assert server.at(13, 18) == ["Warp"]


def test_a_moved_date_is_told_again_but_another_hour_is_not(server: Server) -> None:
    assert server.at(11, 18) == ["Regatta"]
    server.found = [ends("Regatta", 14, 15)]
    assert server.at(12, 18) == []
    server.found = [ends("Regatta", 15)]
    assert server.at(13, 18) == ["Regatta"]


def test_a_server_that_was_off_catches_up_but_not_at_night(server: Server) -> None:
    assert server.at(11, 22) == []
    assert server.at(12, 20, 30) == ["Regatta"]


def test_a_failing_push_service_is_asked_again_later(server: Server) -> None:
    server.status = 503
    assert server.at(11, 18) == []
    server.status = 201
    assert server.at(11, 18, 5) == []
    assert server.at(11, 18, 11) == ["Regatta"]


def test_a_device_that_is_gone_is_removed_and_so_is_one_of_a_deleted_profile(server: Server) -> None:
    server.status = 410
    server.at(11, 18)
    assert server.store.devices() == []
    server.store.save_device(THEIRS.endpoint, P, THEIRS.p256dh, THEIRS.auth, "Europe/Stockholm", 0)
    server.store.delete_profile(P)
    assert server.store.devices() == []


def test_nothing_is_sent_during_an_update(server: Server, config: Config) -> None:
    config.status.mkdir(parents=True, exist_ok=True)
    (config.status / "maintenance").touch()
    assert server.at(11, 18) == []
    (config.status / "maintenance").unlink()
    assert server.at(11, 18, 2) == ["Regatta"]


def test_the_hour_holds_when_the_clocks_change() -> None:
    for day in (27, 28, 29):
        now = datetime(2027, 3, day, 18, 30, tzinfo=STOCKHOLM).astimezone(UTC)
        assert last_round(now, STOCKHOLM, 18).astimezone(UTC) == now - timedelta(minutes=30)
    night = datetime(2027, 3, 28, 6, tzinfo=STOCKHOLM).astimezone(UTC)
    assert (last_round(night, STOCKHOLM, 18).day, last_round(night, STOCKHOLM, 18).hour) == (27, 18)


def test_the_longest_message_fits(server: Server) -> None:
    game = next(iter(server.reminders.games.values()))
    text = message([(game, ends("Ä" * 90, 14))] * 40, STOCKHOLM)
    assert len(json.dumps(text, ensure_ascii=False).encode()) < push.MAX_TEXT


def test_rules_are_met_as_in_the_app() -> None:
    player = Player({"q/a": True, "q/zz": True}, {"points": [{"id": "a"}, {"id": "b"}]}, {"roster": True})
    assert player.see(None) and player.see("a") and player.see({"any": ["b", "a"]}) and player.see("b", "roster")
    assert not any(player.see(r) for r in ("b", "zz", "", {"all": []}, {"all": ["a", "b"]}, {"any": []}, {}, {"x": ["a"]}, 3))


@pytest.fixture
def client(config: Config) -> Iterator[TestClient]:
    publish(config)
    with TestClient(create_app(config), base_url="http://trailnet.test", headers={"X-TrailNet": "1"}) as client:
        yield client


def test_a_device_signs_up_moves_to_another_profile_and_leaves(client: TestClient, config: Config) -> None:
    device = {"endpoint": THEIRS.endpoint, "p256dh": THEIRS.p256dh, "auth": THEIRS.auth, "timezone": "Europe/Stockholm", "profile": P}
    assert client.post("/api/push/save", json=device).json()["error"] == "no_profile"
    for p in (P, Q):
        client.post("/api/profiles", json={"id": p, "name": "x"})
    store = Store(config.db)
    assert client.post("/api/push/save", json=device).status_code == 200
    first = store.devices()[0]
    store.tell(THEIRS.endpoint, first["last_run"] + 5, {"k": first["last_run"] + 1000})
    assert client.post("/api/push/save", json=device).status_code == 200  # As on every start of the app.
    assert store.devices()[0]["last_run"] == first["last_run"] + 5 and store.told(THEIRS.endpoint) == {"k"}
    assert client.post("/api/push/save", json={**device, "profile": Q}).status_code == 200
    assert [d["profile_id"] for d in store.devices()] == [Q] and store.told(THEIRS.endpoint) == set()
    for bad in ({"timezone": "../etc/passwd"}, {"timezone": None}, {"timezone": ""}, {"endpoint": "https://example.com/"}, {"auth": 3}):
        assert client.post("/api/push/save", json={**device, **bad}).status_code == 400
    assert client.post("/api/push/other", json=device).status_code == 404
    assert client.post("/api/push/save", json=device, headers={"X-TrailNet": "0"}).status_code == 403
    assert client.post("/api/push/remove", json={"endpoint": THEIRS.endpoint}).status_code == 200 and store.devices() == []


def test_the_key_stays_the_same_after_a_restart(client: TestClient, config: Config) -> None:
    key = client.get("/api/push").json()["key"]
    assert len(push.decode(key)) == 65
    with TestClient(create_app(config)) as again:
        assert again.get("/api/push").json()["key"] == key
