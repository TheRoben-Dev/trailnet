"""Public showcase lookups: Enka.Network first, Mihomo when Enka is down.

Only ids, levels and counts are passed on. The app turns them into stats with its own data, so a character
that is newer than the data still imports.
"""

from __future__ import annotations

from typing import Any

import httpx

from trailnet.games import AccountError, AccountResult

ENKA = "https://enka.network/api/hsr/uid/{}"
MIHOMO = "https://api.mihomo.me/sr_info/{}"
MIHOMO_TTL = 300


async def lookup(client: httpx.AsyncClient, uid: str) -> AccountResult:
    try:
        return enka(await get(client, ENKA.format(uid)))
    except AccountError as error:
        # The second source is for outages. It must not be a way around the first one's limits or answers.
        if error.code not in {"unavailable", "changed"}:
            raise
        first = error
    try:
        return mihomo(await get(client, MIHOMO.format(uid)))
    except AccountError as error:
        raise (error if error.code == "not_found" else first) from None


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
    ttl = value.get("ttl")
    return AccountResult(shape(value, "Enka.Network", "https://enka.network"), ttl if isinstance(ttl, int) else 60)


def mihomo(value: dict[str, Any]) -> AccountResult:
    return AccountResult(shape(value, "Mihomo", "https://api.mihomo.me"), MIHOMO_TTL)


def shape(value: dict[str, Any], source: str, url: str) -> dict[str, Any]:
    info = value.get("detailInfo")
    if not isinstance(info, dict):
        raise AccountError("changed", 502, 600)
    shown = [*(info.get("assistAvatarList") or []), *(info.get("avatarDetailList") or [])]
    characters: dict[str, Any] = {}
    try:
        for c in shown:
            if c and str(c["avatarId"]) not in characters:
                characters[str(c["avatarId"])] = character(c)
        return {
            "source": {"label": source, "url": url}, "uid": str(info.get("uid", value.get("uid", ""))),
            "nickname": str(info.get("nickname", ""))[:40], "level": int(info["level"]) if "level" in info else None,
            "characters": list(characters.values()),
        }
    except (KeyError, TypeError, ValueError):
        raise AccountError("changed", 502, 600) from None


def character(c: dict[str, Any]) -> dict[str, Any]:
    cone = c.get("equipment")
    return {
        "id": str(c["avatarId"]), "enhanced": bool(c.get("enhancedId")), "level": int(c["level"]),
        "ascension": int(c.get("promotion", 0)), "eidolon": int(c.get("rank", 0)),
        "cone": {
            "id": str(cone["tid"]), "level": int(cone["level"]), "ascension": int(cone.get("promotion", 0)),
            "rank": int(cone.get("rank", 1)),
        } if cone and cone.get("tid") else None,
        "traces": {str(t["pointId"]): int(t["level"]) for t in c.get("skillTreeList") or []},
        "relics": [
            {
                "id": str(r["tid"]), "level": int(r.get("level", 0)), "main": str(r["mainAffixId"]),
                "subs": [
                    {"id": str(s["affixId"]), "count": int(s["cnt"]), "step": int(s.get("step", 0))}
                    for s in r.get("subAffixList") or []
                ],
            }
            for r in c.get("relicList") or []
        ],
    }
