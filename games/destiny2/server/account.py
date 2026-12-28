"""What a player has done, by their Bungie Name. It needs no login, only the server's own key, and shows what the player lets others see."""

from __future__ import annotations

from typing import Any

import httpx

from trailnet.games import AccountError, AccountResult

BASE = "https://www.bungie.net/Platform"
ID = r"[^/#]{1,26}#[0-9]{1,4}"
TTL = 900
# Profiles, collectibles, Triumphs, and the same for each character.
PARTS = "100,800,900"
NOT_DONE, NOT_FOUND = 4, 1  # Bits of a Triumph's and a collectible's state.
# What Bungie's servers call their problems: https://bungie-net.github.io/multi/schema_Exceptions-PlatformErrorCodes.html
BAD_KEY, BUSY, MISSING, PRIVATE = {2101, 2102, 2107}, {31, 35, 36, 37, 51, 1672}, {217, 1601}, {1665}
Data = dict[str, Any]


async def lookup(client: httpx.AsyncClient, account: str, key: str) -> AccountResult:
    who, _, code = account.rpartition("#")
    found = await ask(client, "Destiny2/SearchDestinyPlayerByBungieName/-1/", key, {"displayName": who, "displayNameCode": int(code)})
    where = member(found)
    return AccountResult(shape(await ask(client, f"Destiny2/{where}/?components={PARTS}", key)), TTL)


async def ask(client: httpx.AsyncClient, path: str, key: str, body: Data | None = None) -> Any:
    """One question to Bungie. Its answers carry a number of their own, and the HTTP status says less."""
    try:
        response = await client.request("POST" if body else "GET", f"{BASE}/{path}", json=body, headers={"X-API-Key": key})
    except httpx.HTTPError:
        raise AccountError("unavailable", 502, 60) from None
    try:
        data = response.json()
        code, wait = int(data["ErrorCode"]), int(data.get("ThrottleSeconds") or 0)
    except (ValueError, KeyError, TypeError, AttributeError):
        raise AccountError("unavailable", 502, 120) from None
    if code in BAD_KEY or response.status_code == 401:
        raise AccountError("bad_key", 409, 5)
    if code in BUSY or response.status_code == 429:
        raise AccountError("rate_limited", 429, max(60, wait))
    if code in MISSING:
        raise AccountError("not_found", 404, 60)
    if code in PRIVATE:
        raise AccountError("private", 403, 60)
    if code != 1:
        raise AccountError("unavailable", 502, 300)
    return data.get("Response")


def member(found: Any) -> str:
    """Where the account is. With Cross Save one platform stands for all of them."""
    try:
        if not found:
            raise AccountError("not_found", 404, 60)
        main = next((m for m in found if m["membershipType"] == m.get("crossSaveOverride")), found[0])
        return f"{int(main['membershipType'])}/Profile/{int(main['membershipId'])}"
    except (KeyError, TypeError, ValueError):
        raise AccountError("changed", 502, 600) from None


def shape(data: Data) -> Data:
    try:
        user = data["profile"]["data"]["userInfo"]
        if "data" not in data["profileRecords"] and "data" not in data["profileCollectibles"]:
            raise AccountError("private", 403, 60)
        records: dict[str, Any] = {}
        items: set[str] = set()
        for part in parts(data, "profileRecords", "characterRecords"):
            for key, r in part.get("records", {}).items():
                done = True if not r["state"] & NOT_DONE else progress(r)
                if done and records.get(key) is not True:
                    records[key] = done if done is True else max(done, records.get(key, 0))
        for part in parts(data, "profileCollectibles", "characterCollectibles"):
            items |= {key for key, c in part.get("collectibles", {}).items() if not c["state"] & NOT_FOUND}
        return {
            "name": str(user.get("bungieGlobalDisplayName") or user["displayName"]), "records": records, "items": sorted(items),
            "source": {"label": "Bungie", "url": "https://www.bungie.net"},
        }
    except (KeyError, TypeError, ValueError, AttributeError):
        raise AccountError("changed", 502, 600) from None


def parts(data: Data, profile: str, characters: str) -> list[Data]:
    """Some things count for the whole account, and some for each character. One character is enough."""
    return [data[profile].get("data") or {}, *(data.get(characters, {}).get("data") or {}).values()]


def progress(record: Data) -> int:
    """How far an unfinished Triumph is, from 1 to 99, or 0 for not at all."""
    steps = record.get("objectives") or record.get("intervalObjectives") or []
    shares = [1.0 if o.get("complete") else min(1.0, o.get("progress", 0) / o["completionValue"]) for o in steps if o.get("completionValue")]
    share = sum(shares) / len(shares) if shares else 0
    return min(99, max(1, round(share * 100))) if share > 0 else 0
