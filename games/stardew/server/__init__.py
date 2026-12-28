"""Stardew Valley: the calendar, collections, bundles, villagers and crops, and what's needed to read a save in the player's browser."""

from typing import Any

import httpx
from trailnet_shared import steam_news

from trailnet.games import ServerModule, Source

from . import upstream
from .dataset import STEAM, assets, build


def fetch_news(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    """Only updates that brought something. The rest is about merchandise, awards and small fixes."""
    return steam_news.fetch(client, STEAM, r"(?i)^(?!.*(?:announced|peek|beta|hotfix|bug fix|anniversary|merch|1\.6\.(?:1[0-4]|[1-3]|[5-8])\b)).*\b\d+\.\d+")


module = ServerModule(
    sources=[
        Source("valley", "stardew-valley-data: items, people, bundles and the game's texts", f"https://www.npmjs.com/package/{upstream.PACKAGE}",
               "MIT, content by ConcernedApe", upstream.fetch, upstream.validate),
        Source("news", "Steam: announcements", steam_news.page(STEAM), "content by ConcernedApe", fetch_news, steam_news.validate),
    ],
    build=build,
    assets=assets,
)
