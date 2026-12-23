"""What is running in the game right now: Void Fissures, the Sortie, the Archon Hunt and Baro Ki'Teer.

The game's own servers publish this for every player alike. Places and missions stay the game's codes here, because a name can be a spoiler
and only the web half knows what the player may see.
"""

from __future__ import annotations

from typing import Any

import httpx

from trailnet.games import AccountError, AccountResult

from .upstream import short

URL = "https://api.warframe.com/cdn/worldState.php"
TTL = 90
Data = dict[str, Any]


async def lookup(client: httpx.AsyncClient) -> AccountResult:
    return AccountResult(shape(await get(client)), TTL)


async def get(client: httpx.AsyncClient) -> Data:
    try:
        response = await client.get(URL)
    except httpx.HTTPError:
        raise AccountError("unavailable", 502, 60) from None
    if response.status_code in {403, 429}:
        raise AccountError("rate_limited", 429, 600)
    if response.status_code != 200:
        raise AccountError("unavailable", 502, 120)
    try:
        data = response.json()
        if not isinstance(data, dict):
            raise TypeError
    except (ValueError, TypeError):
        raise AccountError("changed", 502, 600) from None
    return data


def shape(state: Data) -> Data:
    try:
        if "ActiveMissions" not in state:
            raise KeyError("ActiveMissions")
        fissures = [
            {**running(m), "mission": m["MissionType"], "tier": tier(m["Modifier"]), "hard": m.get("Hard") is True, "storm": False}
            for m in state["ActiveMissions"]
        ]
        storms = [{**running(m), "mission": None, "tier": tier(m["ActiveMissionTier"]), "hard": False, "storm": True} for m in state.get("VoidStorms") or []]
        return {
            "fissures": sorted(fissures + storms, key=lambda f: (f["tier"], f["until"], f["id"])),
            "sortie": hunt(state.get("Sorties"), "Variants"), "archon": hunt(state.get("LiteSorties"), "Missions"), "trader": trader(state.get("VoidTraders")),
        }
    except (KeyError, TypeError, ValueError, AttributeError):
        raise AccountError("changed", 502, 600) from None


def stamp(value: Data) -> int:
    return int(value["$date"]["$numberLong"])


def tier(code: str) -> int:
    return int(code.removeprefix("VoidT"))


def running(mission: Data) -> Data:
    return {"id": mission["_id"]["$oid"], "node": mission["Node"], "from": stamp(mission["Activation"]), "until": stamp(mission["Expiry"])}


def hunt(found: list[Data] | None, name: str) -> Data | None:
    """Three missions in a row, with one boss behind them. Both kinds have the same form."""
    if not found:
        return None
    now = found[0]
    missions = [{"node": m["node"], "mission": m["missionType"], "modifier": m.get("modifierType")} for m in now[name]]
    return {"boss": now["Boss"], "from": stamp(now["Activation"]), "until": stamp(now["Expiry"]), "missions": missions}


def trader(found: list[Data] | None) -> Data | None:
    if not found:
        return None
    now = min(found, key=lambda t: stamp(t["Expiry"]))
    stock = [[short(i["ItemType"].replace("/StoreItems", "")), i["PrimePrice"], i["RegularPrice"]] for i in now.get("Manifest") or []]
    return {"node": now["Node"], "from": stamp(now["Activation"]), "until": stamp(now["Expiry"]), "stock": stock}
