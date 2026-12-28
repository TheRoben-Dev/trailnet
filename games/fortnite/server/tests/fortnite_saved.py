"""Fortnite-API.com's answers as they were on 2026-12-23: the whole map, and 44 of the shop's 401 offers with only the fields the adapter reads."""

from __future__ import annotations

import gzip
import json
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent / "fixtures"
SERVER = HERE.parents[4] / "server"
if str(SERVER) not in sys.path:
    sys.path.insert(0, str(SERVER))
# Two of the messages in the game that day, and an invented one that sells something.
NEWS = {"date": "2026-12-22T14:00:44Z", "motds": [
    {"title": "The Hammer Is Down", "body": "Wield the power of Thor! Mjolnir is unlocked and waiting on the Continent.",
     "sortingPriority": 70, "hidden": False},
    {"title": "A New Era Begins Now", "body": "Explore an uncharted Continent, win a match to become an Infinite. Wield powerful new loot, and more.",
     "sortingPriority": 100, "hidden": False},
    {"title": "Look Your Best", "body": "Get it in the Item Shop.", "sortingPriority": 90, "hidden": False},
]}
CHANGED = datetime(2026, 12, 18, 1, 30, 17, tzinfo=UTC)


def raw() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(gzip.decompress((HERE / "fortnite.json.gz").read_bytes()))
    return data


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `upstream`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored. The offers don't end, so that tests don't depend on the day."""
    upstream, data = part(game, "upstream"), raw()
    shop = upstream.shop(data["shop"])
    for offer in shop["offers"][1:]:
        offer["until"] = None
    shop["offers"][0]["until"] = "2099-01-01T00:00:00Z"
    return {"map": upstream.island(data["map"], CHANGED), "shop": shop, "news": upstream.news(NEWS)}


def player(url: str) -> dict[str, Any]:
    """An invented player, in the form the stats service documents."""
    season = "timeWindow=season" in url
    overall = {"matches": 40, "wins": 4, "kills": 90, "minutesPlayed": 600, "deaths": 36} if season else {
        "matches": 1000, "wins": 50, "kills": 1900, "minutesPlayed": 15000, "deaths": 950}
    return {"account": {"id": "0" * 32, "name": "Made Up"}, "battlePass": {"level": 27, "progress": 40},
            "stats": {"all": {"overall": overall, "solo": overall, "duo": None, "trio": None, "squad": None}, "gamepad": None}}
