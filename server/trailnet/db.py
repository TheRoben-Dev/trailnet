"""Profiles and progress in SQLite.

Progress is a set of small facts, one row per (profile, game, key). Conflicts are resolved per fact:
the latest edit time wins, and equal times are settled by the larger device id. See docs/SYNC.md.
"""

from __future__ import annotations

import json
import sqlite3
import time
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

# Append only. Never edit an entry that has shipped.
MIGRATIONS: list[str] = [
    """
    CREATE TABLE profiles (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL,
      deleted INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE facts (
      profile_id TEXT NOT NULL REFERENCES profiles(id), game TEXT NOT NULL, key TEXT NOT NULL,
      value TEXT NOT NULL, edited_at INTEGER NOT NULL, device TEXT NOT NULL, seq INTEGER NOT NULL,
      PRIMARY KEY (profile_id, game, key)
    ) WITHOUT ROWID;
    CREATE INDEX facts_seq ON facts(profile_id, seq);
    CREATE TABLE counter (id INTEGER PRIMARY KEY CHECK (id = 1), seq INTEGER NOT NULL);
    INSERT INTO counter VALUES (1, 0);
    """,
    """
    CREATE TABLE push_key (id INTEGER PRIMARY KEY CHECK (id = 1), key TEXT NOT NULL);
    CREATE TABLE push_devices (
      endpoint TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id), p256dh TEXT NOT NULL,
      auth TEXT NOT NULL, timezone TEXT NOT NULL, last_run INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE TABLE push_told (
      endpoint TEXT NOT NULL REFERENCES push_devices(endpoint) ON DELETE CASCADE, key TEXT NOT NULL,
      until INTEGER NOT NULL, PRIMARY KEY (endpoint, key)
    ) WITHOUT ROWID;
    """,
    "CREATE TABLE service_keys (game TEXT PRIMARY KEY, key TEXT NOT NULL) WITHOUT ROWID",
    """
    ALTER TABLE profiles ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE profiles ADD COLUMN pin TEXT;
    CREATE TABLE sessions (
      token TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES profiles(id), seen_at INTEGER NOT NULL
    ) WITHOUT ROWID;
    CREATE TABLE pin_tries (
      name TEXT PRIMARY KEY, tries INTEGER NOT NULL, next_at INTEGER NOT NULL, last_at INTEGER NOT NULL
    ) WITHOUT ROWID;
    """,
]
SCHEMA = len(MIGRATIONS)
MAX_NAME = 40


class SchemaError(RuntimeError):
    pass


def connect(path: Path) -> sqlite3.Connection:
    path.parent.mkdir(parents=True, exist_ok=True)
    con = sqlite3.connect(path, timeout=10, isolation_level=None)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA journal_mode=WAL")
    con.execute("PRAGMA synchronous=FULL")
    con.execute("PRAGMA foreign_keys=ON")
    return con


@contextmanager
def transaction(con: sqlite3.Connection) -> Iterator[None]:
    con.execute("BEGIN IMMEDIATE")
    try:
        yield
    except BaseException:
        con.execute("ROLLBACK")
        raise
    con.execute("COMMIT")


def schema_version(con: sqlite3.Connection) -> int:
    return int(con.execute("PRAGMA user_version").fetchone()[0])


def migrate(path: Path) -> tuple[int, int]:
    con = connect(path)
    try:
        before = schema_version(con)
        if before > SCHEMA:
            raise SchemaError(f"database schema {before} is newer than this version supports ({SCHEMA})")
        for number in range(before, SCHEMA):
            with transaction(con):
                for statement in MIGRATIONS[number].split(";"):
                    if statement.strip():
                        con.execute(statement)
                con.execute(f"PRAGMA user_version = {number + 1}")
        return before, SCHEMA
    finally:
        con.close()


class Store:
    def __init__(self, path: Path):
        self.path = path
        con = self.open()
        try:
            found = schema_version(con)
        finally:
            con.close()
        if found != SCHEMA:
            raise SchemaError(f"database schema is {found}, expected {SCHEMA}: run `trailnet migrate`")

    def open(self) -> sqlite3.Connection:
        return connect(self.path)

    @contextmanager
    def session(self) -> Iterator[sqlite3.Connection]:
        con = self.open()
        try:
            yield con
        finally:
            con.close()

    def check(self) -> None:
        with self.session() as con:
            con.execute("SELECT count(*) FROM profiles").fetchone()

    def profiles(self) -> list[dict[str, Any]]:
        with self.session() as con:
            rows = con.execute("SELECT id, name, created_at FROM profiles WHERE deleted = 0 ORDER BY created_at")
            return [{"id": r["id"], "name": r["name"], "createdAt": r["created_at"]} for r in rows]

    def save_profile(self, profile_id: str, name: str) -> None:
        with self.session() as con, transaction(con):
            con.execute(
                "INSERT INTO profiles (id, name, created_at) VALUES (?, ?, ?)"
                " ON CONFLICT(id) DO UPDATE SET name = excluded.name",
                (profile_id, name, int(time.time() * 1000)),
            )

    def delete_profile(self, profile_id: str) -> None:
        with self.session() as con, transaction(con):
            self.erase(con, profile_id)

    @staticmethod
    def erase(con: sqlite3.Connection, profile_id: str) -> None:
        con.execute("UPDATE profiles SET deleted = 1, admin = 0, pin = NULL WHERE id = ?", (profile_id,))
        con.execute("DELETE FROM facts WHERE profile_id = ?", (profile_id,))
        con.execute("DELETE FROM push_devices WHERE profile_id = ?", (profile_id,))
        con.execute("DELETE FROM sessions WHERE profile_id = ?", (profile_id,))

    def facts(self, profile_id: str) -> dict[str, dict[str, Any]]:
        """Every fact that is set, by game."""
        out: dict[str, dict[str, Any]] = {}
        with self.session() as con:
            for r in con.execute("SELECT game, key, value FROM facts WHERE profile_id = ?", (profile_id,)):
                if (value := json.loads(r["value"])) is not None:
                    out.setdefault(r["game"], {})[r["key"]] = value
        return out

    def service_key(self, game: str) -> str | None:
        """The key a game's lookup service wants. It never leaves the server again."""
        with self.session() as con:
            row = con.execute("SELECT key FROM service_keys WHERE game = ?", (game,)).fetchone()
            return str(row["key"]) if row else None

    def save_service_key(self, game: str, key: str) -> None:
        with self.session() as con, transaction(con):
            con.execute("INSERT INTO service_keys (game, key) VALUES (?, ?) ON CONFLICT(game) DO UPDATE SET key = excluded.key", (game, key))

    def push_key(self, new: Callable[[], str]) -> str:
        """Devices sign up with this key, so it is made once and kept with the profiles, backups included."""
        with self.session() as con, transaction(con):
            row = con.execute("SELECT key FROM push_key").fetchone()
            if row is None:
                con.execute("INSERT INTO push_key VALUES (1, ?)", (new(),))
                row = con.execute("SELECT key FROM push_key").fetchone()
            return str(row["key"])

    def save_device(self, endpoint: str, profile_id: str, p256dh: str, auth: str, timezone: str, now: int) -> bool:
        """A device gets reminders for one profile. False if that profile is gone."""
        with self.session() as con, transaction(con):
            if con.execute("SELECT 1 FROM profiles WHERE id = ? AND deleted = 0", (profile_id,)).fetchone() is None:
                return False
            con.execute("DELETE FROM push_devices WHERE endpoint = ? AND profile_id != ?", (endpoint, profile_id))
            con.execute(
                "INSERT INTO push_devices VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(endpoint) DO UPDATE SET"
                " p256dh = excluded.p256dh, auth = excluded.auth, timezone = excluded.timezone",
                (endpoint, profile_id, p256dh, auth, timezone, now),
            )
            return True

    def remove_device(self, endpoint: str) -> None:
        with self.session() as con:
            con.execute("DELETE FROM push_devices WHERE endpoint = ?", (endpoint,))

    def devices(self) -> list[dict[str, Any]]:
        with self.session() as con:
            return [dict(r) for r in con.execute("SELECT * FROM push_devices")]

    def told(self, endpoint: str) -> set[str]:
        with self.session() as con:
            return {r["key"] for r in con.execute("SELECT key FROM push_told WHERE endpoint = ?", (endpoint,))}

    def tell(self, endpoint: str, now: int, keys: dict[str, int]) -> None:
        """Remembers a finished round and what was in it, until each of those has passed."""
        with self.session() as con, transaction(con):
            found = con.execute("UPDATE push_devices SET last_run = ? WHERE endpoint = ?", (now, endpoint)).rowcount
            con.execute("DELETE FROM push_told WHERE until < ?", (now,))
            if found:
                con.executemany("INSERT OR REPLACE INTO push_told VALUES (?, ?, ?)", [(endpoint, k, t) for k, t in keys.items()])

    def exchange(
        self, profile_id: str, since: int, facts: list[dict[str, Any]], clock_offset: int = 0
    ) -> dict[str, Any] | None:
        """Apply a device's edits, then return every fact it has not seen. None if the profile is gone."""
        now = int(time.time() * 1000)
        with self.session() as con, transaction(con):
            row = con.execute("SELECT deleted FROM profiles WHERE id = ?", (profile_id,)).fetchone()
            if row is None or row["deleted"]:
                return None
            for f in facts:
                # The device clock is corrected by its measured offset and can never win from the future.
                edited = min(int(f["editedAt"]) + clock_offset, now)
                old = con.execute(
                    "SELECT edited_at, device FROM facts WHERE profile_id = ? AND game = ? AND key = ?",
                    (profile_id, f["game"], f["key"]),
                ).fetchone()
                if old is not None and (old["edited_at"], old["device"]) >= (edited, f["device"]):
                    continue
                con.execute("UPDATE counter SET seq = seq + 1")
                con.execute(
                    "INSERT INTO facts VALUES (?, ?, ?, ?, ?, ?, (SELECT seq FROM counter))"
                    " ON CONFLICT(profile_id, game, key) DO UPDATE SET value = excluded.value,"
                    " edited_at = excluded.edited_at, device = excluded.device, seq = excluded.seq",
                    (profile_id, f["game"], f["key"], json.dumps(f["value"]), edited, f["device"]),
                )
            top = int(con.execute("SELECT seq FROM counter").fetchone()[0])
            rows = con.execute(
                "SELECT game, key, value, edited_at, device FROM facts WHERE profile_id = ? AND seq > ? ORDER BY seq",
                (profile_id, since if since <= top else 0),
            ).fetchall()
        return {
            "cursor": top,
            "reset": since > top,
            "facts": [
                {
                    "game": r["game"],
                    "key": r["key"],
                    "value": json.loads(r["value"]),
                    "editedAt": r["edited_at"],
                    "device": r["device"],
                }
                for r in rows
            ],
        }


def new_id() -> str:
    return uuid.uuid4().hex
