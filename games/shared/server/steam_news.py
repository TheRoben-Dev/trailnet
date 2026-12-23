"""What a game's makers announce on Steam. Steam gives it to anyone as JSON, without a key."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import httpx

from trailnet.games import SourceError

API = "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/"


def page(app: int) -> str:
    return f"https://store.steampowered.com/news/app/{app}"


def fetch(client: httpx.Client, app: int) -> dict[str, Any]:
    response = client.get(API, params={"appid": str(app), "count": "10", "maxlength": "1", "feeds": "steam_community_announcements"})
    response.raise_for_status()
    return announcements(response.json(), app)


def announcements(raw: dict[str, Any], app: int) -> dict[str, Any]:
    """Only titles and dates. The texts can give the story away, and they're one press from here."""
    try:
        items = [{
            "id": str(int(n["gid"])), "title": " ".join(n["title"].split()), "at": f"{datetime.fromtimestamp(n['date'], UTC):%Y-%m-%dT%H:%M:%SZ}",
            "url": f"{page(app)}/view/{int(n['gid'])}",
        } for n in raw["appnews"]["newsitems"]]
    except (KeyError, TypeError, ValueError, AttributeError) as error:
        raise SourceError(f"the news has a new form: {error!r}") from error
    return {"items": sorted(items, key=lambda n: n["at"], reverse=True)}


def validate(value: dict[str, Any]) -> None:
    if not value["items"]:
        raise SourceError("no announcements")
