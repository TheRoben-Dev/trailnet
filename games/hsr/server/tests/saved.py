"""Saved upstream responses, trimmed to what the adapters read. Nothing in them is made up except the
made-up files.

starrailres-4.7      Mar-7th/StarRailRes, AGPL-3.0: 20 characters and the light cones they need, every relic set
optimizer-6be966a    fribbels/hsr-optimizer, MIT: the source files the adapter reads
activities-470       turnbasedgamedata: the last two endgame cycles, and every cavern and boss with its enemies' weaknesses
upgrades-470         turnbasedgamedata: level curves, synthesis recipes and the Trailblaze Power runs cost
missions-470         turnbasedgamedata: the first missions, up to the end of the Xianzhou Luofu story
showcase-real-480    Enka.Network on 2026-12-23: four characters, without the account's ID, name and texts
lore-made-up         invented books and archive entries in the shape of turnbasedgamedata, because the real texts aren't ours to publish
achievements-4.7     Mar-7th/StarRailRes, AGPL-3.0: a few achievements of every group and version
notices-480         the game's notice board on 2026-12-22, with some notices cut short and pictures left out
"""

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


def read(name: str) -> Any:
    path = next(HERE.glob(f"{name}*"))
    return json.loads(gzip.decompress(path.read_bytes()) if path.suffix == ".gz" else path.read_text("utf-8"))


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `builds`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored. The mission list comes from the repository's own copy."""
    raw = read("starrailres")
    resources = part(game, "resources").normalize(raw["files"], raw["info"])
    builds = part(game, "builds").normalize({k: v.encode() for k, v in read("optimizer").items()})
    known = set(resources["characters"])
    for key in ("characters", "released"):
        builds[key] = {k: v for k, v in builds[key].items() if k.removesuffix("b1") in known}
    notices, lore = read("notices"), read("lore")
    return {
        "resources": resources, "builds": builds, "activities": part(game, "activities").normalize(read("activities")),
        "upgrades": part(game, "upgrades").normalize(read("upgrades")),
        "lore": part(game, "lore").normalize(lore["tables"], lore["texts"]),
        "news": part(game, "news").normalize(notices["list"], notices["content"]),
        "achievements": {**part(game, "achievements").normalize(read("achievements")), "gameVersion": resources["gameVersion"]},
    }
