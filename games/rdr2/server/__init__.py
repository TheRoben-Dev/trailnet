"""Red Dead Redemption 2: marker data and the published dataset."""

from typing import Any

import httpx
from trailnet_shared import steam_news

from trailnet.games import ServerModule, Source

from . import wild
from .dataset import build
from .upstream import SITE

LICENSE = "public domain (Unlicense)"

STEAM = 1174180


def fetch_news(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    return steam_news.fetch(client, STEAM)


module = ServerModule(
    sources=[
        Source("markers", "RDOMap: story mode collectibles", SITE, LICENSE, wild.fetch_markers, wild.validate_markers),
        Source("wildlife", "RDOMap: animals, fish and plants", SITE, LICENSE, wild.fetch_wildlife, wild.validate_wildlife),
        Source("news", "Steam: announcements", steam_news.page(STEAM), "content by Rockstar Games", fetch_news, steam_news.validate),
    ],
    build=build,
    assets=lambda _: {"cover.jpg": steam_news.cover(STEAM)},
)
