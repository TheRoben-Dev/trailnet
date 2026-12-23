"""Open GTA 6 Map's places as they were on 2026-12-23 (commit 3ebf8561, by fbritoferreira, CC BY 4.0), trimmed to the kinds and fields the adapter reads.

The ground is made up: its real outlines were traced from the game's own map, so they're only ever downloaded by a server.
"""

from __future__ import annotations

import gzip
import json
import math
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent / "fixtures"
SERVER = HERE.parents[4] / "server"
if str(SERVER) not in sys.path:
    sys.path.insert(0, str(SERVER))


def locations() -> list[dict[str, Any]]:
    data: list[dict[str, Any]] = json.loads(gzip.decompress((HERE / "locations.json.gz").read_bytes()))
    return data


def outlines() -> dict[str, Any]:
    """An egg-shaped island with a few rings and spokes."""
    def egg(size: float) -> list[list[float]]:
        return [[round(400 + 180 * size * math.cos(a / 30 * math.pi), 2), round(480 + 250 * size * math.sin(a / 30 * math.pi), 2)] for a in range(60)]

    def lines(kind: str, found: list[list[list[float]]]) -> list[dict[str, Any]]:
        return [{"properties": {"kind": kind}, "geometry": {"type": "LineString", "coordinates": c}} for c in found]

    ring = [*egg(.6), egg(.6)[0]]
    return {
        "land": [[egg(1)]], "rails": {"features": lines("rail", [egg(.8)])},
        "roads": {"features": [
            *lines("highway", [ring]), *lines("main", [[[400, 480], egg(.9)[n]] for n in range(0, 60, 12)]),
            *lines("street", [egg(.3)]), *lines("minor", [egg(.1)]),
        ]},
    }


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `leonida`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored."""
    leonida = part(game, "leonida")
    return {"markers": leonida.markers({"locations": locations()}), "ground": leonida.ground(outlines())}
