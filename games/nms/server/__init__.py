"""No Man's Sky: every recipe, the portal glyphs, and what's needed to read a save in the player's browser."""

from typing import Any

import httpx
from trailnet_shared import steam_news

from trailnet.games import ServerModule, Source

from . import upstream
from .dataset import STEAM, assets, build


def fetch_news(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    """Only updates of the game. The rest is about events, awards and plushies."""
    return steam_news.fetch(client, STEAM, r"(?i)^introducing(?!.* for )|\(\d+\.\d+\)")


module = ServerModule(
    sources=[
        Source("recipes", "nms-items-interface: items, refining and cooking", f"https://github.com/{upstream.TABLES}",
               "GPL-3.0, content by Hello Games", upstream.fetch_recipes, upstream.validate_recipes),
        Source("assistant", "Assistant for No Man's Sky: crafting, pictures and the game's texts", f"https://www.npmjs.com/package/{upstream.ASSISTANT}",
               "ISC, content by Hello Games", upstream.fetch_assistant, upstream.validate_assistant),
        Source("saves", "MBINCompiler: names in a save file", f"https://github.com/{upstream.COMPILER}", "MIT",
               upstream.fetch_saves, upstream.validate_saves),
        Source("news", "Steam: announcements", steam_news.page(STEAM), "content by Hello Games", fetch_news, steam_news.validate),
    ],
    build=build,
    assets=assets,
)
