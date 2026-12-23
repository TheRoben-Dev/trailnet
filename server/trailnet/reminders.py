"""Once a day, at the hour the player picked, each device hears about what ends or starts soon.

A round covers everything up to the next one, so nothing gets less notice than the player asked for. What a device has
been told is remembered, and nothing is told twice unless its date moves to another day.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from .config import Config
from .db import Store
from .files import read_json
from .games import Game, Player, Reminder
from .push import Gone, PushError, Sender, Target
from .sync import published_root

log = logging.getLogger("trailnet.reminders")
HOUR, DAYS = 18, 2  # The same defaults as in web/src/core/push.ts.
LATE = timedelta(hours=3)  # A server that was off still sends a round this much later, but not in the middle of the night.
RETRY = 600
MAX_LINES = 8
Due = list[tuple[Game, Reminder]]


def last_round(now: datetime, zone: ZoneInfo, hour: int) -> datetime:
    local = now.astimezone(zone)
    at = local.replace(hour=hour, minute=0, second=0, microsecond=0)
    # Compared in UTC, because times in the same zone are compared by the clock on the wall.
    return at if at.astimezone(UTC) <= now else at - timedelta(days=1)


def number(value: Any, low: int, high: int, fallback: int) -> int:
    return value if type(value) is int and low <= value <= high else fallback


def key(game: Game, r: Reminder) -> str:
    return f"{game.id}/{r.key}/{r.at.astimezone(UTC):%Y-%m-%d}"


def coming(game: Game, files: dict[str, Any], facts: dict[str, dict[str, Any]]) -> list[Reminder]:
    if game.server.reminders is None or "progress" not in files:
        return []
    mine, core = facts.get(game.id, {}), facts.get("core", {})
    show = {scope: core.get(f"show/{scope}") is True for scope in ("story", "roster")}
    found = game.server.reminders(files, Player(mine, files["progress"], show))
    return [r for r in found if mine.get(f"remind/{r.kind}") is not False]


def select(found: Due, now: datetime, started: datetime, days: int, told: set[str]) -> Due:
    def soon(r: Reminder) -> bool:
        return now < r.at <= started + timedelta(days=1 if r.starts else days + 1)

    return sorted(((g, r) for g, r in found if soon(r) and key(g, r) not in told), key=lambda x: x[1].at)


def message(due: Due, zone: ZoneInfo) -> dict[str, str]:
    """Dates are written out, because a phone that was off may show this a day later."""
    def text(r: Reminder) -> str:
        at = r.at.astimezone(zone)
        return f"{r.verb} {at:%a} {at.day} {at:%b} at {at:%H:%M}"

    if len(due) == 1:
        game, r = due[0]
        when = text(r)
        return {"title": r.name, "body": f"{when[0].upper()}{when[1:]} · {game.name}", "url": r.url}
    lines = [f"{r.name} {text(r)}" for _, r in due]
    if len(lines) > MAX_LINES:
        lines[MAX_LINES - 1:] = [f"and {len(lines) - MAX_LINES + 1} more"]
    games = {g.id for g, _ in due}
    urls = {r.url for _, r in due}
    url = urls.pop() if len(urls) == 1 else f"/{games.pop()}" if len(games) == 1 else "/"
    return {"title": f"{len(due)} reminders", "body": "\n".join(lines), "url": url}


class Reminders:
    def __init__(self, config: Config, store: Store, games: dict[str, Game], sender: Sender, clock: Callable[[], float] = time.time):
        self.config, self.store, self.games, self.sender, self.clock = config, store, games, sender, clock
        self.wait: dict[str, float] = {}

    def published(self) -> dict[str, dict[str, Any]]:
        root = published_root(self.config.data)
        index = read_json(root / "index.json", {"games": {}})["games"]
        out = {}
        for game in self.games.values():
            entry = index.get(game.id, {})
            if game.server.reminders and entry.get("version"):
                folder: Path = root / game.id / entry["version"]
                out[game.id] = {name: read_json(folder / f"{name}.json") for name in entry["files"]}
        return out

    def plan(self) -> list[tuple[dict[str, Any], Due, ZoneInfo]]:
        """Whose round it is, and what is in it."""
        now = datetime.fromtimestamp(self.clock(), UTC)
        files: dict[str, dict[str, Any]] | None = None
        out = []
        for device in self.store.devices():
            if self.wait.get(device["endpoint"], 0) > now.timestamp():
                continue
            try:
                facts = self.store.facts(device["profile_id"])
                core, zone = facts.get("core", {}), ZoneInfo(device["timezone"])
                started = last_round(now, zone, number(core.get("remind/hour"), 0, 23, HOUR))
                if device["last_run"] >= started.timestamp() or now - started.astimezone(UTC) > LATE:
                    continue
                files = self.published() if files is None else files
                found: Due = []
                for name, published in files.items():
                    try:
                        found += [(self.games[name], r) for r in coming(self.games[name], published, facts)]
                    except Exception:
                        log.exception("%s reminders failed", name)
                days = number(core.get("remind/days"), 1, 14, DAYS)
                out.append((device, select(found, now, started, days, self.store.told(device["endpoint"])), zone))
            except Exception:
                log.exception("a device's reminders failed")
        return out

    async def run_due(self) -> None:
        if (self.config.status / "maintenance").exists():
            return  # An update may put the database back, and then this would be sent twice.
        for device, due, zone in await asyncio.to_thread(self.plan):
            endpoint, now = device["endpoint"], self.clock()
            try:
                if due:
                    ttl = min(7 * 86400, int(due[-1][1].at.timestamp() - now))
                    await self.sender.send(Target(endpoint, device["p256dh"], device["auth"]), message(due, zone), ttl)
                    log.info("sent %d reminders to a device", len(due))
                await asyncio.to_thread(self.store.tell, endpoint, int(now), {key(g, r): int(r.at.timestamp()) for g, r in due})
                self.wait.pop(endpoint, None)
            except Gone:
                log.info("a device no longer takes reminders and was removed")
                await asyncio.to_thread(self.store.remove_device, endpoint)
            except Exception as error:
                self.wait[endpoint] = now + RETRY
                reason = error if isinstance(error, PushError) else type(error).__name__  # Never the device's address.
                log.warning("reminders to a device failed, trying again in %d minutes: %s", RETRY // 60, reason)

    async def run(self) -> None:
        while True:
            try:
                await self.run_due()
            except Exception:
                log.exception("reminders failed")
            await asyncio.sleep(60 - self.clock() % 60)
