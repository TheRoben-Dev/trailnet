from __future__ import annotations

import sqlite3
import time
from pathlib import Path
from typing import Any

import pytest

from trailnet import db

A, B, P = "a" * 32, "b" * 32, "c" * 32
NOW = int(time.time() * 1000)


def fact(value: Any, at: int, device: str = A, key: str = "q/x") -> dict[str, Any]:
    return {"game": "g", "key": key, "value": value, "editedAt": at, "device": device}


@pytest.fixture
def store(tmp_path: Path) -> db.Store:
    db.migrate(tmp_path / "t.sqlite3")
    store = db.Store(tmp_path / "t.sqlite3")
    store.save_profile(P, "Test")
    return store


def value(store: db.Store) -> Any:
    reply = store.exchange(P, 0, [])
    assert reply is not None
    return {f["key"]: f["value"] for f in reply["facts"]}


def test_later_edit_wins_whatever_order_devices_sync_in(store: db.Store) -> None:
    store.exchange(P, 0, [fact(True, NOW - 1000, A)])
    store.exchange(P, 0, [fact(None, NOW - 5000, B)])  # An older offline edit that arrives late.
    assert value(store) == {"q/x": True}
    store.exchange(P, 0, [fact(None, NOW - 10, B)])
    assert value(store) == {"q/x": None}


def test_different_facts_from_two_devices_are_both_kept(store: db.Store) -> None:
    store.exchange(P, 0, [fact(True, NOW - 9, A, "q/a")])
    store.exchange(P, 0, [fact(True, NOW - 9, B, "q/b")])
    assert value(store) == {"q/a": True, "q/b": True}


def test_same_time_is_settled_the_same_way_in_both_orders(tmp_path: Path) -> None:
    results = []
    for order in ((A, B), (B, A)):
        path = tmp_path / f"{order[0][0]}.sqlite3"
        db.migrate(path)
        store = db.Store(path)
        store.save_profile(P, "Test")
        for device in order:
            store.exchange(P, 0, [fact(device[0], NOW - 50, device)])
        results.append(value(store))
    assert results[0] == results[1] == {"q/x": "b"}


def test_a_fast_clock_cannot_win_forever(store: db.Store) -> None:
    store.exchange(P, 0, [fact("future", NOW + 10**9, A)])
    time.sleep(0.005)
    store.exchange(P, 0, [fact("now", int(time.time() * 1000), B)])
    assert value(store) == {"q/x": "now"}


def test_cursor_only_returns_what_is_new_and_reports_a_restored_backup(store: db.Store) -> None:
    first = store.exchange(P, 0, [fact(1, NOW - 9)])
    assert first is not None
    again = store.exchange(P, first["cursor"], [])
    assert again is not None and again["facts"] == [] and again["reset"] is False
    ahead = store.exchange(P, first["cursor"] + 40, [])
    assert ahead is not None and ahead["reset"] is True and len(ahead["facts"]) == 1


def test_deleted_profile_stays_deleted(store: db.Store) -> None:
    store.exchange(P, 0, [fact(1, NOW - 9)])
    store.delete_profile(P)
    store.save_profile(P, "Late rename from an offline device")
    assert store.profiles() == []
    assert store.exchange(P, 0, [fact(1, NOW)]) is None


def test_migrate_keeps_data_and_refuses_a_newer_database(store: db.Store, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(db, "MIGRATIONS", [*db.MIGRATIONS, "ALTER TABLE profiles ADD COLUMN extra TEXT"])
    monkeypatch.setattr(db, "SCHEMA", db.SCHEMA + 1)
    assert db.migrate(store.path) == (db.SCHEMA - 1, db.SCHEMA)
    assert [p["name"] for p in store.profiles()] == ["Test"]
    monkeypatch.undo()
    with pytest.raises(db.SchemaError):
        db.migrate(store.path)
    with pytest.raises(db.SchemaError):
        db.Store(store.path)


def test_failed_migration_changes_nothing(store: db.Store, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(db, "MIGRATIONS", [*db.MIGRATIONS, "CREATE TABLE half (x); SELECT broken FROM nowhere"])
    monkeypatch.setattr(db, "SCHEMA", db.SCHEMA + 1)
    with pytest.raises(sqlite3.OperationalError):
        db.migrate(store.path)
    con = sqlite3.connect(store.path)
    assert con.execute("SELECT count(*) FROM sqlite_master WHERE name = 'half'").fetchone() == (0,)
    con.close()
