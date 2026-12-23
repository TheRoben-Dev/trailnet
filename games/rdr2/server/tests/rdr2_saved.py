"""RDOMap's files as they were on 2026-12-23 (commit edae49d, public domain), trimmed to what the adapters read.

rdomap.json.gz       story collectibles, sights, plants and English names. Of each animal group, every sixth spawn.
"""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path
from typing import Any

# One real announcement, and an invented one that names a place from the last part of the story.
NEWS = {"items": [
    {"id": "2", "title": "Rewards All Over Cholla Springs", "at": "2026-06-30T16:00:00Z", "url": "https://store.steampowered.com/news/app/1174180/view/2",
     "headings": []},
    {"id": "1833968530900662", "title": "A Bustling Frontier Benefits All Roles in Red Dead Online", "at": "2026-06-02T14:29:54Z",
     "url": "https://store.steampowered.com/news/app/1174180/view/1833968530900662", "headings": ["Made Up Name From The Story"]},
]}
HERE = Path(__file__).parent / "fixtures"
SERVER = HERE.parents[4] / "server"
if str(SERVER) not in sys.path:
    sys.path.insert(0, str(SERVER))


def raw() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(gzip.decompress((HERE / "rdomap.json.gz").read_bytes()))
    return data


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `wild`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored."""
    wild, data = part(game, "wild"), raw()
    return {"markers": wild.markers(data), "wildlife": wild.wildlife(data), "news": NEWS}
