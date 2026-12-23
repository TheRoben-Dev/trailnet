"""A player's public profile, the one every player can open in the game.

It's found by the account's id and needs no login. The game's server blocks whoever asks too often, so an answer is kept for an hour.
"""

from __future__ import annotations

import json
from typing import Any

import httpx

from trailnet.games import AccountError, AccountResult

from .upstream import short

HOSTS = {"pc": "api", "ps4": "api-ps4", "xb1": "api-xb1", "swi": "api-swi", "mob": "api-mob", "and": "api-and"}
URL = "https://{}.warframe.com/cdn/getProfileViewingData.php?playerId={}"
ID = rf"({'|'.join(HOSTS)})~[0-9a-f]{{24}}"
TTL = 3600
Data = dict[str, Any]


async def lookup(client: httpx.AsyncClient, account: str) -> AccountResult:
    platform, _, player = account.partition("~")
    return AccountResult(shape(await get(client, URL.format(HOSTS[platform], player))), TTL)


async def get(client: httpx.AsyncClient, url: str) -> Data:
    try:
        response = await client.get(url)
    except httpx.HTTPError:
        raise AccountError("unavailable", 502, 60) from None
    status = response.status_code
    # It uses 409 for an account that isn't there, and says so only in the text.
    if status in {400, 404} or (status == 409 and "not find" in response.text[:200]):
        raise AccountError("not_found", 404, 600)
    if status in {403, 409, 429}:
        raise AccountError("rate_limited", 429, 3600)
    if status != 200:
        raise AccountError("unavailable", 502, 300)
    try:
        # It says that it's a web page, so the text is read as it is.
        data = json.loads(response.text)
        if not isinstance(data, dict):
            raise TypeError
    except (ValueError, TypeError):
        raise AccountError("changed", 502, 600) from None
    return data


def shape(data: Data) -> Data:
    if not data.get("Results"):
        raise AccountError("not_found", 404, 600)
    try:
        player = data["Results"][0]
        nodes: dict[str, int] = {}
        for m in player.get("Missions") or []:
            if m.get("Completes"):
                nodes[m["Tag"]] = nodes.get(m["Tag"], 0) | (2 if m.get("Tier") == 1 else 1)
        return {
            # The last sign is the platform's logo, in a font only the game has.
            "name": "".join(c for c in str(player["DisplayName"]) if not "\ue000" <= c <= "\uf8ff"), "rank": int(player.get("PlayerLevel") or 0),
            "xp": {short(i["ItemType"]): int(i["XP"]) for i in player["LoadOutInventory"]["XPInfo"] if i.get("XP")},
            "nodes": nodes, "skills": {k: int(v) for k, v in (player.get("PlayerSkills") or {}).items() if k.startswith("LPS_")},
            "operator": player.get("UnlockedOperator") is True,
            "source": {"label": "Warframe", "url": "https://www.warframe.com"},
        }
    except (KeyError, TypeError, ValueError, AttributeError, IndexError):
        raise AccountError("changed", 502, 600) from None
