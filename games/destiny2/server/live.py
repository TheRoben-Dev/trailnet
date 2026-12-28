"""What is on this week: the raids with a weekly challenge, and what Xûr sells while he's here.

Bungie's servers tell this to anyone with a key. Raids and items stay the game's numbers here, and the web half adds the names.
"""

from __future__ import annotations

from typing import Any

import httpx

from trailnet.games import AccountError, AccountResult

from .account import ask

XUR = "2190858386"
SALES = 402
TTL = 900
Data = dict[str, Any]


async def lookup(client: httpx.AsyncClient, key: str) -> AccountResult:
    return AccountResult(shape(await ask(client, "Destiny2/Milestones/", key), await ask(client, f"Destiny2/Vendors/?components={SALES}", key)), TTL)


def shape(milestones: Any, vendors: Any) -> Data:
    try:
        week = {str(key): m.get("endDate") for key, m in milestones.items() if any(a.get("challengeObjectiveHashes") for a in m.get("activities") or [])}
        sold = ((vendors.get("sales") or {}).get("data") or {}).get(XUR)
        return {"milestones": week, "xur": None if sold is None else sorted({str(i["itemHash"]) for i in sold["saleItems"].values()})}
    except (KeyError, TypeError, AttributeError):
        raise AccountError("changed", 502, 600) from None
