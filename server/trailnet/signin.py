"""Accounts: who is asking, and what they may do.

An account is a profile with a PIN. Until somebody makes a profile the admin, there are none, and everyone on the tailnet can
open every profile. From then on every request needs a session, and a session opens one profile only, the admin's included.

A PIN is short, so what protects it is that guessing is slow: tries are counted per name, in the database, before the PIN is
looked at. The hash only slows down somebody who already has the database.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import sqlite3
import threading
import time
from dataclasses import dataclass
from typing import Any

from .db import MAX_NAME, Store, new_id, transaction

DAY = 86400
# A device that isn't used for this long has to sign in again.
SESSION_DAYS = 180
FREE_TRIES, FIRST_WAIT, LONGEST_WAIT = 5, 30, 3600
_hashing = threading.Lock()  # Each hash takes 32 MB, so a flood of tries does one at a time.


class SignInError(Exception):
    def __init__(self, code: str, status: int, retry_after: int | None = None):
        super().__init__(code)
        self.code, self.status, self.retry_after = code, status, retry_after


@dataclass(frozen=True)
class Account:
    id: str
    name: str
    admin: bool


@dataclass(frozen=True)
class Visitor:
    """`accounts` says whether this server has them. Without, there is no `me`, and nobody needs one."""

    accounts: bool
    me: Account | None

    def owns(self, profile: str) -> bool:
        return not self.accounts or (self.me is not None and self.me.id == profile)


def same_name(name: str) -> str:
    return " ".join(name.split()).casefold()


def valid_name(name: Any) -> str:
    if not isinstance(name, str) or not 0 < len(name.strip()) <= MAX_NAME:
        raise SignInError("invalid_name", 400)
    return name.strip()


def valid_pin(pin: Any) -> str:
    if not isinstance(pin, str) or not re.fullmatch(r"[0-9]{4,12}", pin):
        raise SignInError("invalid_pin", 400)
    # 1111, 1234 and 9876 are what anyone tries first, and the first few tries are free.
    if len({int(b) - int(a) for a, b in zip(pin, pin[1:], strict=False)} | {2}) == 2 and abs(int(pin[1]) - int(pin[0])) <= 1:
        raise SignInError("weak_pin", 400)
    return pin


def _scrypt(pin: str, salt: bytes) -> bytes:
    with _hashing:
        return hashlib.scrypt(pin.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=2**26, dklen=32)


def hash_pin(pin: str) -> str:
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_scrypt(pin, salt).hex()}"


def check_pin(pin: str, saved: str | None) -> bool:
    """Takes as long when there is nothing to compare with, so the time doesn't tell which names exist."""
    salt, _, expected = (saved or f"{'0' * 32}$").partition("$")
    return hmac.compare_digest(_scrypt(pin, bytes.fromhex(salt)).hex(), expected)


def _token_key(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _accounts_on(con: sqlite3.Connection) -> bool:
    return con.execute("SELECT 1 FROM profiles WHERE admin = 1 AND deleted = 0").fetchone() is not None


def _find(con: sqlite3.Connection, profile: str) -> sqlite3.Row:
    row: sqlite3.Row | None = con.execute("SELECT * FROM profiles WHERE id = ? AND deleted = 0", (profile,)).fetchone()
    if row is None:
        raise SignInError("no_profile", 404)
    return row


def _named(con: sqlite3.Connection, name: str) -> list[sqlite3.Row]:
    rows = con.execute("SELECT * FROM profiles WHERE deleted = 0 ORDER BY created_at").fetchall()
    return [r for r in rows if same_name(r["name"]) == same_name(name)]


def _free_name(con: sqlite3.Connection, name: str, profile: str) -> None:
    if any(r["id"] != profile for r in _named(con, name)):
        raise SignInError("name_taken", 409)


def _other_admin(con: sqlite3.Connection, profile: str) -> None:
    """Without an admin, the server would open every profile to everyone again."""
    if con.execute("SELECT 1 FROM profiles WHERE admin = 1 AND deleted = 0 AND id != ?", (profile,)).fetchone() is None:
        raise SignInError("last_admin", 409)


def _set_pin(con: sqlite3.Connection, profile: str, hashed: str) -> None:
    """Every device has to sign in again, and gets its reminders back when it does."""
    con.execute("UPDATE profiles SET pin = ? WHERE id = ?", (hashed, profile))
    con.execute("DELETE FROM sessions WHERE profile_id = ?", (profile,))
    con.execute("DELETE FROM push_devices WHERE profile_id = ?", (profile,))


def _open_session(con: sqlite3.Connection, profile: str) -> str:
    token, now = secrets.token_urlsafe(32), int(time.time())
    con.execute("DELETE FROM sessions WHERE seen_at < ?", (now - SESSION_DAYS * DAY,))
    con.execute("INSERT INTO sessions VALUES (?, ?, ?)", (_token_key(token), profile, now))
    return token


class SignIn:
    def __init__(self, store: Store):
        self.store = store

    def visitor(self, token: str | None) -> Visitor:
        with self.store.session() as con:
            if not _accounts_on(con):
                return Visitor(False, None)
            now = int(time.time())
            row = con.execute(
                "SELECT p.id, p.name, p.admin, s.seen_at FROM sessions s JOIN profiles p ON p.id = s.profile_id"
                " WHERE s.token = ? AND s.seen_at >= ? AND p.deleted = 0",
                (_token_key(token or ""), now - SESSION_DAYS * DAY),
            ).fetchone()
            if row is None:
                return Visitor(True, None)
            if row["seen_at"] < now - DAY:
                con.execute("UPDATE sessions SET seen_at = ? WHERE token = ?", (now, _token_key(token or "")))
            return Visitor(True, Account(row["id"], row["name"], bool(row["admin"])))

    def start(self, profile: str, pin: Any) -> str:
        """Makes a profile the first admin, which switches accounts on. Returns a session for it."""
        hashed = hash_pin(valid_pin(pin))
        with self.store.session() as con, transaction(con):
            if _accounts_on(con):
                raise SignInError("accounts_on", 409)
            _find(con, profile)
            con.execute("UPDATE profiles SET admin = 1 WHERE id = ?", (profile,))
            _set_pin(con, profile, hashed)
            # Signed up while everything was open, so any of them could belong to anybody.
            con.execute("DELETE FROM push_devices")
            return _open_session(con, profile)

    def _count_try(self, name: str) -> None:
        now, key = int(time.time()), same_name(name)
        with self.store.session() as con, transaction(con):
            con.execute("DELETE FROM pin_tries WHERE last_at < ?", (now - DAY,))
            row = con.execute("SELECT tries, next_at FROM pin_tries WHERE name = ?", (key,)).fetchone()
            if row and row["next_at"] > now:
                raise SignInError("too_many_tries", 429, row["next_at"] - now)
            tries = (row["tries"] if row else 0) + 1
            wait = 0 if tries < FREE_TRIES else min(LONGEST_WAIT, FIRST_WAIT * 2 ** min(tries - FREE_TRIES, 20))
            con.execute("INSERT OR REPLACE INTO pin_tries VALUES (?, ?, ?, ?)", (key, tries, now + wait, now))

    def _check(self, name: str, pin: Any) -> tuple[str, str]:
        """The account with this name and PIN, and the PIN's hash. A wrong name and a wrong PIN look the same."""
        self._count_try(name)
        with self.store.session() as con:
            row = next((r for r in _named(con, name) if r["pin"]), None)
        good = check_pin(pin if isinstance(pin, str) and len(pin) <= 12 else "", row["pin"] if row else None)
        if row is None or not good:
            raise SignInError("wrong_pin", 403)
        return str(row["id"]), str(row["pin"])

    def sign_in(self, name: Any, pin: Any) -> str:
        profile, hashed = self._check(valid_name(name), pin)
        with self.store.session() as con, transaction(con):
            if _find(con, profile)["pin"] != hashed:  # Changed while this was being checked.
                raise SignInError("wrong_pin", 403)
            con.execute("DELETE FROM pin_tries WHERE name = ?", (same_name(name),))
            return _open_session(con, profile)

    def sign_out(self, token: str | None) -> None:
        with self.store.session() as con:
            con.execute("DELETE FROM sessions WHERE token = ?", (_token_key(token or ""),))

    def change_pin(self, me: Account, current: Any, pin: Any) -> str:
        """Signs every device out, and returns a new session for this one."""
        hashed = hash_pin(valid_pin(pin))
        self._check(me.name, current)
        with self.store.session() as con, transaction(con):
            con.execute("DELETE FROM pin_tries WHERE name = ?", (same_name(me.name),))
            _set_pin(con, me.id, hashed)
            return _open_session(con, me.id)

    def rename(self, profile: str, name: Any) -> None:
        name = valid_name(name)
        with self.store.session() as con, transaction(con):
            _find(con, profile)
            _free_name(con, name, profile)
            con.execute("UPDATE profiles SET name = ? WHERE id = ?", (name, profile))

    # What only the admin can do. None of it shows anything from inside an account.

    def accounts(self) -> list[dict[str, Any]]:
        with self.store.session() as con:
            rows = con.execute("SELECT id, name, admin, pin FROM profiles WHERE deleted = 0 ORDER BY created_at").fetchall()
            return [{"id": r["id"], "name": r["name"], "admin": bool(r["admin"]), "hasPin": r["pin"] is not None} for r in rows]

    def create(self, name: Any, pin: Any) -> str:
        name, hashed, profile = valid_name(name), hash_pin(valid_pin(pin)), new_id()
        with self.store.session() as con, transaction(con):
            _free_name(con, name, profile)
            con.execute(
                "INSERT INTO profiles (id, name, created_at, pin) VALUES (?, ?, ?, ?)", (profile, name, int(time.time() * 1000), hashed),
            )
        return profile

    def set_pin(self, profile: str, pin: Any) -> None:
        hashed = hash_pin(valid_pin(pin))
        with self.store.session() as con, transaction(con):
            row = _find(con, profile)
            _free_name(con, row["name"], profile)
            _set_pin(con, profile, hashed)
            con.execute("DELETE FROM pin_tries WHERE name = ?", (same_name(row["name"]),))

    def set_admin(self, profile: str, admin: Any) -> None:
        if not isinstance(admin, bool):
            raise SignInError("invalid_request", 400)
        with self.store.session() as con, transaction(con):
            if _find(con, profile)["pin"] is None:
                raise SignInError("no_pin", 409)
            if not admin:
                _other_admin(con, profile)
            con.execute("UPDATE profiles SET admin = ? WHERE id = ?", (int(admin), profile))

    def remove(self, profile: str) -> None:
        with self.store.session() as con, transaction(con):
            _find(con, profile)
            _other_admin(con, profile)
            self.store.erase(con, profile)

    def reset_pin(self, name: str) -> tuple[str, str]:
        """For whoever runs the server, when the admin's PIN is lost. Returns the account's name and its new PIN."""
        with self.store.session() as con:
            if not _accounts_on(con):
                raise SignInError("accounts_off", 409)
            found = _named(con, name)
        found = [r for r in found if r["pin"]] or found
        if len(found) != 1:
            raise SignInError("name_taken" if found else "no_profile", 404)
        while True:
            pin = f"{secrets.randbelow(10**6):06}"
            try:
                self.set_pin(found[0]["id"], pin)
            except SignInError as error:
                if error.code != "weak_pin":
                    raise
            else:
                return found[0]["name"], pin
