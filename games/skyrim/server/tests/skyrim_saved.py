"""Parts of the real sources as they were on 2026-12-23: every place with its position, and every ingredient with its effects. The books are invented."""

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
LINK = "https://store.steampowered.com/news/app/489830/view"
NEWS = {"items": [
    {"id": "9", "title": "The Elder Scrolls V: Skyrim - Update 9.9 (made up)", "at": "2026-12-20T16:00:00Z", "url": f"{LINK}/9", "headings": []},
    {"id": "8", "title": "The Elder Scrolls V: Skyrim Anniversary Edition - Update 1.7.99 (Updated Aug 27)",
     "at": "2026-08-20T14:55:37Z", "url": f"{LINK}/8", "headings": []},
]}


def books(game: Any) -> dict[str, str]:
    """An invented text for each book in content/entries.yaml. One of them names a dragon from later."""
    shelves = yaml.safe_load((game.content / "entries.yaml").read_text("utf-8"))
    out = {page: f"<b>Page 1</b>\n\nA made-up book, number {n}.\nNothing in it is from the game.\n\nThe end."
           for n, page in enumerate(p for rules in shelves.values() for r in rules for p in r["pages"])}
    out["There Be Dragons"] = "A made-up traveller has met Mirmulnir."
    return out


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `books`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored."""
    synced: dict[str, Any] = json.loads(gzip.decompress((HERE / "skyrim.json.gz").read_bytes()))
    return {**synced, "books": {"schema": part(game, "books").SCHEMA, "versions": {}, "books": books(game)}, "news": NEWS}
