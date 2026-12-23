"""Saved upstream responses, trimmed to what the adapters read. Nothing in them is made up except the
made-up files.

enka-store-3.4       EnkaNetwork/API-docs, store/zzz on 2026-12-23: English names only, without skins and colours
zenlessdata-3.2      ZenlessData on 2026-12-23: the tables and texts the adapters read, without other agents and items
achievements-3.2     ZenlessData on 2026-12-23: a few achievements of every group
notices-3.4          the game's notice board on 2026-12-23, with some notices cut short and pictures left out
lore-made-up         invented files and letters in the shape of ZenlessData, because the real texts aren't ours to publish
showcase-made-up     written by hand after Enka's documentation, because there is no permission for a real account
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
    """What a sync would have stored."""
    raw = read("zenlessdata")
    out = {"resources": part(game, "resources").normalize(read("enka-store"))}
    for name in ("builds", "upgrades"):
        module = part(game, name)
        out[name] = module.normalize({t: part(game, "tables").unwrap(raw["tables"][t], t) for t in module.KNOWN}, raw["text"])
    lore = read("lore")
    out["lore"] = part(game, "lore").normalize(lore["cards"], lore["texts"])
    notices = read("notices")
    out["news"] = part(game, "news").normalize(notices["list"], notices["content"])
    quests = part(game, "quests")
    out["quests"] = quests.normalize(raw["tables"][quests.ORDER]["X"], raw["text"])
    achievements, saved = part(game, "achievements"), read("achievements")
    out["achievements"] = achievements.normalize({achievements.TABLE: part(game, "tables").unwrap(saved["table"], achievements.TABLE)}, saved["text"])
    return out
