"""Public showcase lookups through Enka.Network. Only ids, levels and rolls are passed on, and the app turns them into stats."""

from __future__ import annotations

from typing import Any

import httpx

from trailnet.games import AccountError, AccountResult

ENKA = "https://enka.network/api/zzz/uid/{}"


async def lookup(client: httpx.AsyncClient, uid: str) -> AccountResult:
    return enka(await get(client, ENKA.format(uid)))


async def get(client: httpx.AsyncClient, url: str) -> dict[str, Any]:
    try:
        response = await client.get(url)
    except httpx.HTTPError:
        raise AccountError("unavailable", 502, 60) from None
    status = response.status_code
    if status == 429:
        wait = response.headers.get("retry-after", "")
        raise AccountError("rate_limited", 429, min(int(wait), 3600) if wait.isdigit() else 120)
    if status == 400:
        raise AccountError("invalid_id", 400)
    if status == 404:
        raise AccountError("not_found", 404, 300)
    if status == 424:
        raise AccountError("maintenance", 503, 900)
    if status != 200:
        raise AccountError("unavailable", 502, 120)
    try:
        value = response.json()
    except ValueError:
        value = None
    if not isinstance(value, dict):
        raise AccountError("changed", 502, 600)
    return value


def enka(value: dict[str, Any]) -> AccountResult:
    info = value.get("PlayerInfo")
    if not isinstance(info, dict):
        raise AccountError("changed", 502, 600)
    try:
        profile = (info.get("SocialDetail") or {}).get("ProfileDetail") or {}
        agents: dict[str, Any] = {}
        for a in (info.get("ShowcaseDetail") or {}).get("AvatarList") or []:
            # An agent the player has hidden stays out, whatever else the answer says about it.
            if a and not a.get("IsHidden"):
                agents.setdefault(str(a["Id"]), agent(a))
        ttl = value.get("ttl")
        return AccountResult({
            "source": {"label": "Enka.Network", "url": "https://enka.network"}, "uid": str(profile.get("Uid", value.get("uid", ""))),
            "nickname": str(profile.get("Nickname", ""))[:40], "level": int(profile["Level"]) if "Level" in profile else None,
            "characters": list(agents.values()),
        }, ttl if isinstance(ttl, int) else 60)
    except (KeyError, TypeError, ValueError, AttributeError):
        raise AccountError("changed", 502, 600) from None


def agent(a: dict[str, Any]) -> dict[str, Any]:
    engine = a.get("Weapon")
    mindscape = int(a.get("TalentLevel") or 0)
    return {
        "id": str(a["Id"]), "level": int(a["Level"]), "ascension": max(0, int(a.get("PromotionLevel", 1)) - 1), "eidolon": mindscape,
        "core": int(a.get("CoreSkillEnhancement") or 0),
        "cone": {
            "id": str(engine["Id"]), "level": int(engine["Level"]), "ascension": int(engine.get("BreakLevel") or 0),
            "rank": int(engine.get("UpgradeLevel") or 1),
        } if engine and engine.get("Id") else None,
        "skills": {str(s["Index"]): int(s["Level"]) for s in skills(a.get("SkillLevelList"))},
        "discs": [disc(d["Slot"], d["Equipment"]) for d in a.get("EquippedList") or [] if d.get("Equipment")],
    }


def skills(value: Any) -> list[dict[str, Any]]:
    """The documentation calls this a dict, and answers have it as a list of records."""
    if isinstance(value, dict):
        return [{"Index": k, "Level": v} for k, v in value.items()]
    return value or []


def disc(slot: Any, d: dict[str, Any]) -> dict[str, Any]:
    main = (d.get("MainStatList") or d["MainPropertyList"])[0]
    return {
        "id": str(d["Id"]), "slot": int(slot), "level": int(d.get("Level") or 0), "main": [str(main["PropertyId"]), int(main["PropertyValue"])],
        "subs": [[str(s["PropertyId"]), int(s["PropertyValue"]), int(s.get("PropertyLevel") or 1)] for s in d.get("RandomPropertyList") or []],
    }
