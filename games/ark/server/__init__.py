"""ARK: Survival Ascended: every creature you can tame or breed, what it eats, and how long its young take to grow."""

from typing import Any

import httpx
from trailnet_shared import steam_news

from trailnet.games import ServerModule, Source

from . import notes, rates, upstream
from .dataset import STEAM, assets, build, reminders


def fetch_news(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    """Only what came out. The weekly Community Crunch is about plans, contests and events."""
    return steam_news.fetch(client, STEAM, r"(?i)\b(out|available|is|are) (now|live)\b(?!.*(sale|weekend|event))")


module = ServerModule(
    sources=[
        Source("creatures", "ARK Smart Breeding: creatures, food and growing up", f"https://github.com/{upstream.VALUES}",
               "MIT, names by Studio Wildcard", upstream.fetch_creatures, upstream.validate_creatures),
        Source("pictures", "Ark Species Images: creatures", f"https://github.com/{upstream.PICTURES}", "MIT, creatures by Studio Wildcard",
               upstream.fetch_pictures, upstream.validate_pictures),
        Source("lore", "ARK Official Community Wiki: explorer notes", notes.PAGE, "CC BY-NC-SA 4.0, texts by Studio Wildcard", notes.fetch, notes.validate),
        Source("rates", "Studio Wildcard: rates of the official servers", f"{rates.BASE}/{rates.FILES['official']}", "content by Studio Wildcard",
               rates.fetch, rates.validate),
        Source("news", "Steam: announcements", steam_news.page(STEAM), "content by Studio Wildcard", fetch_news, steam_news.validate),
    ],
    build=build,
    assets=assets,
    reminders=reminders,
)
