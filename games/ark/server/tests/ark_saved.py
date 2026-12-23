"""Parts of the real sources as they were on 2026-12-23: 24 creatures and what they eat. The news titles are real, and the pictures aren't here."""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path
from typing import Any

import yaml

HERE = Path(__file__).parent / "fixtures"
SERVER = HERE.parents[4] / "server"
if str(SERVER) not in sys.path:
    sys.path.insert(0, str(SERVER))
LINK = "https://store.steampowered.com/news/app/2399830/view"
NEWS = {"items": [
    {"id": "9", "title": "ARK: Made-up Island is now live!", "at": "2026-12-20T16:00:00Z", "url": f"{LINK}/9", "headings": []},
    {"id": "8", "title": "ARK: Dragontopia and ARK Galaxy Wars available now!", "at": "2026-12-11T19:00:00Z", "url": f"{LINK}/8", "headings": []},
    {"id": "7", "title": "Community Crunch 531: Unreal Engine 5.8, Enigmasaur and Giga TLC out now!",
     "at": "2026-11-07T02:00:00Z", "url": f"{LINK}/7", "headings": []},
]}


SMALL = {"tame": 4.5, "hatch": 4, "grow": 4, "cuddle": 0.6}


def notes(game: Any) -> dict[str, dict[str, list[str]]]:
    """Invented notes, as many as content/entries.yaml asks for. One of them names a guardian from much later."""
    out: dict[str, dict[str, list[str]]] = {}
    for rule in yaml.safe_load((game.content / "entries.yaml").read_text("utf-8")):
        listed = out.setdefault(rule["page"], {}).setdefault(rule["part"], [])
        for n in range(len(listed) + 1, rule.get("to", rule["from"] + 2) + 1):
            listed.append(f"Made-up note {n} by {rule['page']}.\n\nNothing in it is from the game.")
    out["Helena Walker"]["The Island notes"][1] = "A made-up dream about the King Titan."
    return out


def raw() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(gzip.decompress((HERE / "ark.json.gz").read_bytes()))
    return data


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `upstream`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored."""
    upstream, data = part(game, "upstream"), raw()
    return {
        "creatures": {"schema": upstream.SCHEMA, "version": "97.0.1", "creatures": upstream.creatures(data["values"])},
        "pictures": upstream.pictures(data["pictures"]), "news": NEWS,
        "lore": {"schema": 1, "versions": {}, "notes": notes(game)},
        "rates": {"servers": {"official": {"tame": 1, "hatch": 1, "grow": 1, "cuddle": 1}, "small": SMALL}},
    }
