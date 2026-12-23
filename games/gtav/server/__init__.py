"""Grand Theft Auto V and GTA Online: what lies where, every vehicle, and what the city reads and hears."""

from typing import Any

import httpx
from trailnet_shared import steam_news

from trailnet.games import ServerModule, Source

from . import collectibles, ground, lore, vehicles
from .dataset import build

STEAM = 271590
CONTENT = "content by Rockstar Games"
DUMPS = f"no licence given, {CONTENT}"
# A post for each week's bonuses and discounts isn't an update.
BRINGS = r"(?i)\b(new|now available|holidays|halloween|update)\b"


def fetch_news(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    return steam_news.fetch(client, STEAM, BRINGS)


module = ServerModule(
    sources=[
        Source("story", "GTAV-Archipelago and GTA V Save Editor: story mode collectibles", collectibles.ARCHIPELAGO, "MIT and Apache-2.0",
               collectibles.fetch_story, collectibles.validate_story),
        Source("online", "CollectiblesV: GTA Online collectibles", collectibles.MOD, "no licence given",
               collectibles.fetch_online, collectibles.validate_online),
        Source("ground", "DurtyFree's GTA V data dumps: roads and rails", ground.SITE, DUMPS, ground.fetch, ground.validate),
        Source("vehicles", "DurtyFree's GTA V data dumps: vehicles", ground.SITE, DUMPS, vehicles.fetch, vehicles.validate),
        Source("lore", "GTA Wiki: news, posts and papers from the game", lore.PAGE, "CC BY-NC-SA 3.0, texts by Rockstar Games",
               lore.fetch, lore.validate),
        Source("news", "Steam: announcements", steam_news.page(STEAM), CONTENT, fetch_news, steam_news.validate),
    ],
    build=build,
    assets=lambda _: {"cover.jpg": steam_news.cover(STEAM)},
)
