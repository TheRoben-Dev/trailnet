"""An invented game for tests. It has keepers instead of characters, and no gacha, relics or accounts."""

from collections.abc import Callable
from typing import Any

from trailnet.games import ServerModule
from trailnet.lore import entry


def build(_: dict[str, dict[str, Any]], load: Callable[[str], Any]) -> dict[str, Any]:
    world = load("world")
    letter = [(None, "The lamp is lit.\n\n<align=\"right\">A keeper</align>", None), ("ZQENTRYPART", "ZQENTRYLATER", "reef")]
    entries = [
        entry("letter", "harbor", "A letter in a lamp", "", letter, None),
        entry("log", "deep", "ZQENTRYTITLE", "ZQENTRYABOUT", [(None, "ZQENTRYBODY", None)], "reef"),
        entry("last", "harbor", "ZQENTRYLAST", "", [(None, "ZQENTRYEND", None)], "ending"),
    ]
    return {"progress": world["progress"], "keepers": world["keepers"], "entries": entries,
            "achievements": world["achievements"]}


module = ServerModule(build=build)
