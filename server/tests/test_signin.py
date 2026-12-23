from __future__ import annotations

import time
from collections.abc import Iterator
from typing import Any

import pytest
from starlette.testclient import TestClient

from trailnet import app as app_module
from trailnet import cli, db, signin
from trailnet.config import Config
from trailnet.sync import publish

HEAD = {"X-TrailNet": "1"}
ANNA, BO, D = "a" * 32, "b" * 32, "d" * 32
PIN, OTHER = "2580", "8063"
# Any point on the curve will do as a device's key.
KEY = "BGsX0fLhLEJH-Lzm5WOkQPJ3A32BLeszoPShOUXYmMKWT-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU"


class Device(TestClient):
    def send_to(self, path: str, value: Any = None, method: str = "POST") -> Any:
        return self.request(method, path, json=value if value is not None else {}, headers=HEAD)

    def facts(self, profile: str, *facts: dict[str, Any]) -> Any:
        return self.send_to(f"/api/profiles/{profile}/exchange", {"now": int(time.time() * 1000), "since": 0, "facts": list(facts)})


@pytest.fixture
def app(config: Config) -> Any:
    publish(config)
    return app_module.create_app(config)


@pytest.fixture
def device(app: Any) -> Iterator[Any]:
    """Makes devices, each with cookies of its own."""
    yield lambda: Device(app, base_url="http://trailnet.test")


@pytest.fixture
def anna(device: Any) -> Device:
    """Two profiles from before accounts, with something in each. Then Anna's becomes the admin."""
    d: Device = device()
    for profile, name in ((ANNA, "Anna"), (BO, "Bo")):
        assert d.send_to("/api/profiles", {"id": profile, "name": name}).status_code == 200
        fact = {"game": "lanternfall", "key": "q/arrive", "value": name, "editedAt": 1, "device": D}
        assert d.facts(profile, fact).status_code == 200
    assert d.send_to("/api/accounts/start", {"id": ANNA, "pin": PIN}).status_code == 200
    return d


def enter(d: Device, name: str, pin: str) -> int:
    return int(d.send_to("/api/session", {"name": name, "pin": pin}).status_code)


def test_a_database_from_before_accounts_keeps_everything(tmp_path: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    path = tmp_path / "old.sqlite3"
    with monkeypatch.context() as old:
        old.setattr(db, "SCHEMA", 3)
        db.migrate(path)
    con = db.connect(path)
    con.execute("INSERT INTO profiles (id, name, created_at) VALUES (?, 'Anna', 1)", (ANNA,))
    con.execute("INSERT INTO facts VALUES (?, 'g', 'k', '7', 1, ?, 1)", (ANNA, D))
    con.close()
    assert db.migrate(path) == (3, db.SCHEMA)
    store = db.Store(path)
    assert store.facts(ANNA) == {"g": {"k": 7}}
    assert signin.SignIn(store).visitor(None) == signin.Visitor(False, None)


def test_every_api_address_is_closed_without_a_session(app: Any, anna: Device, device: Any) -> None:
    stranger, tried = device(), 0
    for route in app.routes:
        for method in route.methods - {"HEAD"}:
            if not route.path.startswith("/api/") or route.path in {"/api/session", "/api/accounts/start"}:
                continue
            path = route.path.replace("{id}", ANNA).replace("{game}", "lanternfall").replace("{account}", "1").replace("{action}", "save")
            reply = stranger.send_to(path, method=method)
            assert (reply.status_code, reply.json()) == (401, {"error": "signed_out"}), f"{method} {path}"
            tried += 1
    assert tried > 15
    assert stranger.send_to("/api/accounts/start", {"id": BO, "pin": PIN}).status_code == 409


def test_an_account_opens_its_own_profile_and_no_other(anna: Device, device: Any) -> None:
    assert [p["name"] for p in anna.get("/api/profiles").json()["profiles"]] == ["Anna"]
    assert anna.facts(ANNA).json()["facts"][0]["value"] == "Anna"
    assert anna.facts(BO).status_code == 403  # Not the admin either.

    bo = device()
    assert enter(bo, "Bo", PIN) == 403  # It has no PIN yet, so nobody gets in.
    assert anna.send_to(f"/api/accounts/{BO}", {"pin": OTHER}).status_code == 200
    assert enter(bo, " bo ", OTHER) == 200
    shown = bo.get("/api/profiles").json()
    assert [p["id"] for p in shown["profiles"]] == [BO] and (shown["accounts"], shown["admin"]) == (True, False)
    assert bo.facts(BO).json()["facts"][0]["value"] == "Bo"

    push = {"endpoint": "https://fcm.googleapis.com/fcm/send/x", "p256dh": KEY, "auth": "A" * 22, "timezone": "UTC", "profile": ANNA}
    for method, path, value in [
        ("POST", f"/api/profiles/{ANNA}/exchange", {"now": 1, "since": 0, "facts": []}), ("DELETE", f"/api/profiles/{ANNA}", {}),
        ("POST", "/api/profiles", {"id": ANNA, "name": "Mine"}), ("POST", "/api/profiles", {"id": "e" * 32, "name": "New"}),
        ("GET", "/api/accounts", {}), ("POST", "/api/accounts", {"name": "Cy", "pin": PIN}), ("POST", f"/api/accounts/{BO}", {"admin": True}),
        ("DELETE", f"/api/accounts/{ANNA}", {}), ("POST", "/api/updates/update", {}), ("POST", "/api/updates/auto", {"enabled": False}),
        ("POST", "/api/games/lanternfall/key", {"key": "x" * 10}), ("POST", "/api/push/save", push),
    ]:
        assert bo.send_to(path, value, method).status_code == 403, f"{method} {path}"
    assert anna.facts(ANNA).json()["facts"][0]["value"] == "Anna"
    assert bo.send_to("/api/push/save", {**push, "profile": BO}).status_code == 200


def test_the_admin_makes_and_removes_accounts(anna: Device, device: Any) -> None:
    assert anna.send_to("/api/accounts", {"name": "Cy", "pin": OTHER}).status_code == 200
    assert anna.send_to("/api/accounts", {"name": " cY ", "pin": OTHER}).json()["error"] == "name_taken"
    listed = anna.get("/api/accounts").json()["accounts"]
    assert [(a["name"], a["admin"], a["hasPin"]) for a in listed] == [("Anna", True, True), ("Bo", False, False), ("Cy", False, True)]
    cy, cy_id = device(), listed[2]["id"]
    assert enter(cy, "Cy", OTHER) == 200
    assert anna.send_to(f"/api/accounts/{BO}", {"admin": True}).json()["error"] == "no_pin"
    assert anna.send_to(f"/api/accounts/{cy_id}", {"admin": True}).status_code == 200
    assert cy.get("/api/accounts").status_code == 200
    assert anna.send_to(f"/api/accounts/{cy_id}", {"admin": False}).status_code == 200
    assert cy.get("/api/accounts").status_code == 403
    assert anna.send_to(f"/api/accounts/{cy_id}", method="DELETE").status_code == 200
    assert cy.get("/api/profiles").status_code == 401 and enter(cy, "Cy", OTHER) == 403


def test_the_last_admin_stays(anna: Device) -> None:
    """Without one, every profile would be open to everyone again."""
    for reply in (
        anna.send_to(f"/api/accounts/{ANNA}", {"admin": False}), anna.send_to(f"/api/accounts/{ANNA}", method="DELETE"),
        anna.send_to(f"/api/profiles/{ANNA}", method="DELETE"),
    ):
        assert reply.json()["error"] == "last_admin"


def test_a_new_pin_signs_other_devices_out(anna: Device, device: Any) -> None:
    second = device()
    assert enter(second, "Anna", PIN) == 200
    assert anna.send_to(f"/api/accounts/{ANNA}", {"pin": OTHER}).status_code == 403  # Not without the current one.
    assert anna.send_to("/api/session/pin", {"current": OTHER, "pin": OTHER}).status_code == 403
    assert anna.send_to("/api/session/pin", {"current": PIN, "pin": OTHER}).status_code == 200
    assert anna.get("/api/profiles").status_code == 200 and second.get("/api/profiles").status_code == 401
    assert enter(second, "Anna", PIN) == 403 and enter(second, "Anna", OTHER) == 200
    cookie = second.cookies["trailnet"]
    second.send_to("/api/session", method="DELETE")
    second.cookies.set("trailnet", cookie)
    assert second.get("/api/profiles").status_code == 401


@pytest.mark.parametrize("name", ["Anna", "Nobody"])
def test_guessing_gets_slower_and_a_restart_does_not_help(
    anna: Device, device: Any, config: Config, monkeypatch: pytest.MonkeyPatch, name: str,
) -> None:
    now = time.time()
    monkeypatch.setattr(signin.time, "time", lambda: now)
    waits = []
    for _ in range(4):
        assert enter(device(), name, "0852") == 403
    for _ in range(9):
        assert enter(device(), name, "0852") == 403
        restarted = Device(app_module.create_app(config), base_url="http://trailnet.test")
        reply = restarted.send_to("/api/session", {"name": f" {name.upper()} ", "pin": PIN})  # Not even with the right one.
        assert reply.status_code == 429
        waits.append(reply.json()["retryAfter"])
        now += waits[-1]
    assert waits == [30, 60, 120, 240, 480, 960, 1920, 3600, 3600]
    assert anna.get("/api/profiles").status_code == 200  # Whoever is signed in stays signed in.


@pytest.mark.parametrize(("pin", "error"), [
    ("123", "invalid_pin"), ("12a4", "invalid_pin"), ("1" * 13, "invalid_pin"), (2580, "invalid_pin"), (None, "invalid_pin"), ("٢٥٨٠", "invalid_pin"),
    ("1234", "weak_pin"), ("0000", "weak_pin"), ("987654", "weak_pin"),
])
def test_pins_that_are_refused(anna: Device, pin: Any, error: str) -> None:
    assert anna.send_to("/api/accounts", {"name": "Cy", "pin": pin}).json()["error"] == error


@pytest.mark.parametrize("pin", ["1357", "1212", "1123", "13579", "2580"])
def test_pins_that_are_fine(pin: str) -> None:
    assert signin.valid_pin(pin) == pin


def test_the_cookie_is_out_of_reach_for_scripts_and_other_sites(anna: Device, device: Any) -> None:
    for headers, secure in ((HEAD, False), ({**HEAD, "X-Forwarded-Proto": "https"}, True)):
        cookie = device().post("/api/session", json={"name": "Anna", "pin": PIN}, headers=headers).headers["set-cookie"].lower()
        assert "httponly" in cookie and "samesite=strict" in cookie and ("; secure" in cookie) is secure


def test_an_unused_session_ends(anna: Device, monkeypatch: pytest.MonkeyPatch) -> None:
    now = time.time()
    monkeypatch.setattr(signin.time, "time", lambda: now)
    for _ in range(2):  # Used now and then, it goes on.
        now += 170 * signin.DAY
        assert anna.get("/api/profiles").status_code == 200
    now += 181 * signin.DAY
    assert anna.get("/api/profiles").status_code == 401


def test_a_lost_admin_pin_is_replaced_on_the_server(
    config: Config, anna: Device, device: Any, capsys: pytest.CaptureFixture[str],
) -> None:
    for _ in range(5):
        enter(device(), "Anna", "0852")
    assert enter(device(), "Anna", PIN) == 429
    assert cli.reset_pin(config, "nobody") == 1 and "Anna, Bo" in capsys.readouterr().err
    assert cli.reset_pin(config, "anna") == 0
    pin = capsys.readouterr().out.split(" is ")[1][:6]
    assert anna.get("/api/profiles").status_code == 401
    assert enter(anna, "Anna", pin) == 200 and anna.get("/api/accounts").status_code == 200
