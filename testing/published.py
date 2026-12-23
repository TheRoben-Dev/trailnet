"""Prints a game's published files as JSON, built from saved data. Used by the web tests."""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "server"), str(ROOT / "games/hsr/server/tests")]

from saved import inputs, read  # noqa: E402
from trailnet.files import dumps  # noqa: E402
from trailnet.games import load_game  # noqa: E402
from trailnet.guides import compile_guides  # noqa: E402

game = load_game(ROOT / sys.argv[1])


def load(name: str) -> object:
    import yaml

    return yaml.safe_load((game.content / f"{name}.yaml").read_text("utf-8"))


files = game.server.build(inputs(game) if game.id == "hsr" else {}, load)
points = {p["id"] for p in files["progress"]["points"]}
files["guides"] = {"guides": compile_guides([game.content / "guides"], game.id, points)[0]}
if game.id == "hsr":
    files["overrides"] = {}
    account = sys.modules[game.server.account.__module__]
    for key, name in {"showcase": "showcase-made-up", "realShowcase": "showcase-real"}.items():
        files[key] = {**account.enka(read(name)).data, "fetchedAt": "2026-12-22T12:00:00Z", "stale": False}
sys.stdout.buffer.write(dumps(json.loads(dumps(files))))
