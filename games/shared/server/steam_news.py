"""What a game's makers announce on Steam. Steam gives it to anyone as JSON, without a key."""

from __future__ import annotations

import re
import string
from datetime import UTC, datetime
from typing import Any

import httpx

from trailnet.games import SourceError

API = "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/"


def page(app: int) -> str:
    return f"https://store.steampowered.com/news/app/{app}"


def cover(app: int) -> str:
    """The wide picture of a game in a Steam library. Each server downloads it, and it's never part of this repository."""
    return f"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app}/library_hero.jpg"


def fetch(client: httpx.Client, app: int, only: str = "") -> dict[str, Any]:
    response = client.get(API, params={"appid": str(app), "count": "50", "feeds": "steam_community_announcements"})
    response.raise_for_status()
    return announcements(response.json(), app, only)


def announcements(raw: dict[str, Any], app: int, only: str = "") -> dict[str, Any]:
    """Titles, dates and headings, of those whose title matches `only`. The texts stay behind: they can give the story away, and they're one
    press from here. A heading can too, so show one only once it has a rule."""
    try:
        items: list[dict[str, Any]] = [{
            "id": str(int(n["gid"])), "title": " ".join(n["title"].split()), "at": f"{datetime.fromtimestamp(n['date'], UTC):%Y-%m-%dT%H:%M:%SZ}",
            "url": f"{page(app)}/view/{int(n['gid'])}", "headings": headings(n["contents"]),
        } for n in raw["appnews"]["newsitems"] if re.search(only, n["title"])]
    except (KeyError, TypeError, ValueError, AttributeError) as error:
        raise SourceError(f"the news has a new form: {error!r}") from error
    return {"items": sorted(items, key=lambda n: n["at"], reverse=True)[:5]}


def headings(text: str) -> list[str]:
    """Without their own markup, and not in capitals."""
    found = (" ".join(re.sub(r"\[[^\]]*\]", "", h).split()) for h in re.findall(r"\[h[1-3]\](.*?)\[/h[1-3]\]", text, re.DOTALL))
    return [string.capwords(h) if h.isupper() else h for h in found if h]


def validate(value: dict[str, Any]) -> None:
    if not value["items"]:
        raise SourceError("no announcements")
