"""A player's public stats, by display name. Epic shares them only while "Public Game Stats" is on.

The service wants a free key, which the player enters once in the app. Epic's id for the account isn't passed on.
"""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

import httpx

from trailnet.games import AccountError, AccountResult

URL = "https://fortnite-api.com/v2/stats/br/v2?name={}&accountType={}&timeWindow={}"
ID = r"(epic|psn|xbl)~[^\x00-\x1f\x7f]{1,64}"
MODES = ("overall", "solo", "duo", "squad")
COUNTS = {"matches": "matches", "wins": "wins", "kills": "kills", "minutes": "minutesPlayed"}
TTL = 600


async def lookup(client: httpx.AsyncClient, account: str, key: str) -> AccountResult:
    kind, _, name = account.partition("~")
    windows = {w: await get(client, URL.format(quote(name, safe=""), kind, w), key) for w in ("season", "lifetime")}
    return AccountResult(shape(windows), TTL)


async def get(client: httpx.AsyncClient, url: str, key: str) -> dict[str, Any]:
    try:
        response = await client.get(url, headers={"Authorization": key})
    except httpx.HTTPError:
        raise AccountError("unavailable", 502, 60) from None
    status = response.status_code
    if status == 401:
        raise AccountError("bad_key", 409, 5)
    if status == 403:
        raise AccountError("private", 403, 60)
    if status == 404:
        raise AccountError("not_found", 404, 60)
    if status == 429:
        wait = response.headers.get("retry-after", "")
        raise AccountError("rate_limited", 429, min(int(wait), 3600) if wait.isdigit() else 120)
    if status != 200:
        raise AccountError("unavailable", 502, 120)
    try:
        data = response.json()["data"]
        if not isinstance(data, dict):
            raise TypeError
    except (ValueError, KeyError, TypeError):
        raise AccountError("changed", 502, 600) from None
    return data


def shape(windows: dict[str, dict[str, Any]]) -> dict[str, Any]:
    try:
        now = windows["season"]
        level = (now.get("battlePass") or {}).get("level")
        return {
            "name": str(now["account"]["name"]), "level": level if isinstance(level, int) else None,
            "stats": {w: modes(data["stats"]) for w, data in windows.items()},
            "source": {"label": "Fortnite-API.com", "url": "https://fortnite-api.com"},
        }
    except (KeyError, TypeError, ValueError, AttributeError):
        raise AccountError("changed", 502, 600) from None


def modes(stats: dict[str, Any]) -> dict[str, Any]:
    """Someone who hasn't played a mode has nothing there. Rates are worked out in the app, so they always fit the counts."""
    played = stats.get("all") or {}
    return {m: {k: int(played[m][field]) for k, field in COUNTS.items()} for m in MODES if played.get(m)}
