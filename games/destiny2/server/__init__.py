"""Destiny 2: every title and what's left for it, every exotic, which weapon can roll a perk, and the game's own lore books."""

from typing import Any

import httpx
from trailnet_shared import steam_news

from trailnet.games import ServerModule, Source

from . import account, live, upstream
from .dataset import STEAM, assets, build

API = "https://bungie-net.github.io"
BUNGIE = "content by Bungie"


# Not the weekly posts, trailers and things to buy.
NEWS = r"(?i)^(?!.*(this week in|trailer|vidoc|livestream|insights|bundle|sale\b|triumph update$)).*(destiny 2:|live|update|hotfix)"


def fetch_news(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    return steam_news.fetch(client, STEAM, NEWS)


module = ServerModule(
    sources=[
        Source("triumphs", "Bungie: Triumphs and titles", API, BUNGIE, upstream.fetch_triumphs, upstream.validate_triumphs),
        Source("arsenal", "Bungie: weapons and Exotics", API, BUNGIE, upstream.fetch_arsenal, upstream.validate_arsenal),
        Source("lore", "Bungie: lore", API, BUNGIE, upstream.fetch_lore, upstream.validate_lore),
        Source("seasons", "Destiny Item Manager: seasons of items", "https://github.com/DestinyItemManager/d2-additional-info", "MIT",
               upstream.fetch_seasons, upstream.validate_seasons),
        Source("news", "Steam: announcements", steam_news.page(STEAM), BUNGIE, fetch_news, steam_news.validate),
    ],
    build=build,
    account=account.lookup,
    account_id=account.ID,
    account_key=True,
    live=live.lookup,
    assets=assets,
)
