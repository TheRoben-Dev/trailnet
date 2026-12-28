"""Parts of the real sources as they were on 2026-12-23: 87 of the 1,504 items and the recipes between them. The game's texts are its own, so made-up ones
stand in for them, and so do the outlines of the glyphs and the names inside a save. One thing is invented: it's made from gold and names somebody."""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent / "fixtures"
SERVER = HERE.parents[4] / "server"
if str(SERVER) not in sys.path:
    sys.path.insert(0, str(SERVER))
LINK = "https://store.steampowered.com/news/app/275850/view"
# Two real titles, one that isn't in content/updates.yaml, and one that names somebody from the story.
NEWS = {"items": [
    {"id": "9", "title": "Introducing...No Man's Sky: MADE-UP!", "at": "2026-12-20T16:00:00Z", "url": f"{LINK}/9", "headings": []},
    {"id": "8", "title": "Introducing..No Man's Sky: Echoes of Telamon", "at": "2026-12-01T16:00:00Z", "url": f"{LINK}/8", "headings": []},
    {"id": "7", "title": "Introducing..No Man's Sky: FORSAKEN", "at": "2026-10-28T14:05:37Z", "url": f"{LINK}/7", "headings": []},
    {"id": "6", "title": "A complete overhaul to space arrives in the form of No Man's Sky COSMOS (7.0)", "at": "2026-09-09T13:00:12Z", "url": f"{LINK}/6",
     "headings": ["Star Map"]},
]}


def raw() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(gzip.decompress((HERE / "nms.json.gz").read_bytes()))
    return data


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `upstream`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored."""
    upstream, data = part(game, "upstream"), raw()
    return {
        "recipes": {"schema": upstream.SCHEMA, "version": "7.14", "build": "1/2026-11-17", **upstream.recipes(data["tables"])},
        "assistant": {"schema": upstream.SCHEMA, "version": "1.0", **upstream.assistant(data["app"])}, "saves": upstream.saves(data["mapping"]), "news": NEWS,
    }
