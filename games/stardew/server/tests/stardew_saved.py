"""Part of the real package as it was on 2026-12-23: 108 of the things the game counts, thirteen people and the usual bundles. The game's own texts are
invented here, and the pictures aren't here."""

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
LINK = "https://store.steampowered.com/news/app/413150/view"
NEWS = {"items": [
    {"id": "9", "title": "Stardew Valley 1.9.9 Made-up Update", "at": "2026-12-20T16:00:00Z", "url": f"{LINK}/9", "headings": []},
    {"id": "8", "title": "Stardew Valley 1.6.15 Patch now available", "at": "2024-12-20T18:00:00Z", "url": f"{LINK}/8", "headings": []},
    {"id": "7", "title": "1.6.9 Update Now Available", "at": "2024-11-04T18:00:00Z", "url": f"{LINK}/7", "headings": []},
]}


def raw() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(gzip.decompress((HERE / "stardew.json.gz").read_bytes()))
    for listed, what in (("lost-books", "book"), ("secret-notes", "note")):
        for text in data[listed]:
            # Notes that are only a picture keep the source's remark, which says no more than that.
            text["description"] = text["description"] or f"Made-up {what} {text['id']}. Nothing in it is from the game. Day 2 A second day."
    # One text of a book that's open from the start names somebody from much later.
    data["lost-books"][1]["description"] += "\n\nA made-up word about Krobus."
    return data


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `upstream`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored."""
    return {"valley": {"schema": part(game, "upstream").SCHEMA, "version": "1.1.1", "files": raw()}, "news": NEWS}
