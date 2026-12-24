"""The Elder Scrolls V: Skyrim: every place on its map, what can be brewed from what, and its books."""

from typing import Any

import httpx
from trailnet_shared import steam_news

from trailnet.games import ServerModule, Source

from . import alchemy, books, places
from .dataset import build
from .wiki import LICENSE, SITE

STEAM = 489830


def fetch_news(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    """Only what came out, without sales and what others make for sale."""
    return steam_news.fetch(client, STEAM, r"(?i)\bupdate\b(?!.*\bbeta\b)")


module = ServerModule(
    sources=[
        Source("places", "The Elder Scrolls Wiki: places on the map", f"{SITE}/Map_(Skyrim)", LICENSE, places.fetch, places.validate),
        Source("alchemy", "The Elder Scrolls Wiki: alchemy ingredients", f"{SITE}/Ingredients_(Skyrim)", LICENSE, alchemy.fetch, alchemy.validate),
        Source("books", "The Elder Scrolls Wiki: books", books.PAGE, LICENSE, books.fetch, books.validate),
        Source("news", "Steam: announcements", steam_news.page(STEAM), "content by Bethesda", fetch_news, steam_news.validate),
    ],
    build=build,
    assets=lambda _: {"cover.jpg": steam_news.cover(STEAM)},
)
