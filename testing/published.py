"""Prints a game's published files as JSON, built from saved data. Used by the web tests."""

import importlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "server"), *(str(p) for p in ROOT.glob("games/*/server/tests"))]

from trailnet.files import dumps  # noqa: E402
from trailnet.games import load_game  # noqa: E402
from trailnet.guides import compile_guides  # noqa: E402
from trailnet.lore import compile_lore  # noqa: E402

game = load_game(ROOT / sys.argv[1])


def load(name: str) -> object:
    import yaml

    return yaml.safe_load((game.content / f"{name}.yaml").read_text("utf-8"))


# The module with a game's saved data, and the showcases in it, for games that have those. The invented game has neither.
SAVED = {"hsr": "saved", "zzz": "zzz_saved", "rdr2": "rdr2_saved", "fortnite": "fortnite_saved", "warframe": "warframe_saved", "nms": "nms_saved",
         "gtavi": "gtavi_saved", "ark": "ark_saved", "gtav": "gtav_saved", "destiny2": "destiny2_saved", "stardew": "stardew_saved", "skyrim": "skyrim_saved"}
SHOWCASES = {"hsr": {"showcase": "showcase-made-up", "realShowcase": "showcase-real"}, "zzz": {"showcase": "showcase-made-up"}}
saved = importlib.import_module(SAVED[game.id]) if game.id in SAVED else None
files = game.server.build(saved.inputs(game) if saved else {}, load)
points = {p["id"] for p in files["progress"]["points"]}
files["guides"] = {"guides": compile_guides([game.content / "guides"], game.id, points)[0]}
files["lore"], files["texts"], _ = compile_lore(game.content / "lore", points, None, files.pop("entries", ()))
if saved and game.id in SHOWCASES:
    files["overrides"] = {}
    account = sys.modules[game.server.account.__module__]
    for key, name in SHOWCASES[game.id].items():
        files[key] = {**account.enka(saved.read(name)).data, "fetchedAt": "2026-12-22T12:00:00Z", "stale": False}
sys.stdout.buffer.write(dumps(json.loads(dumps(files))))
