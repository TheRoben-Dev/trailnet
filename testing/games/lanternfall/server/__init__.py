"""An invented game for tests. It has keepers instead of characters, and no gacha, relics or accounts."""

from collections.abc import Callable
from typing import Any

from trailnet.games import ServerModule


def build(_: dict[str, dict[str, Any]], load: Callable[[str], Any]) -> dict[str, Any]:
    world = load("world")
    return {"progress": world["progress"], "keepers": world["keepers"], "achievements": world["achievements"]}


module = ServerModule(build=build)
