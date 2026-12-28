"""Fortnite: the current map, the item shop, and public player stats."""

from trailnet.games import ServerModule, Source

from . import account, upstream
from .dataset import assets, build, reminders

LICENSE = "community service, content by Epic Games"

module = ServerModule(
    sources=[
        Source("map", "Fortnite-API.com: map", upstream.SITE, LICENSE, upstream.fetch_map, upstream.validate_map),
        Source("shop", "Fortnite-API.com: item shop", upstream.SITE, LICENSE, upstream.fetch_shop, upstream.validate_shop),
        Source("news", "Fortnite-API.com: news in the game", upstream.SITE, LICENSE, upstream.fetch_news, upstream.validate_news),
    ],
    build=build,
    account=account.lookup,
    account_id=account.ID,
    account_key=True,
    assets=assets,
    prune=True,
    reminders=reminders,
)
