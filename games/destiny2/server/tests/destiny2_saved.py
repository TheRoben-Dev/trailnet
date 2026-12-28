"""Parts of the real tables as they were on 2026-12-23: 5 of the 42 seals and 30 weapons and Exotics. The game's lore and the words about its perks are
its own, so made-up ones stand in for them. The player and what Xûr sells are made up too, in the form Bungie's servers use."""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

HERE = Path(__file__).parent / "fixtures"
SERVER = HERE.parents[4] / "server"
if str(SERVER) not in sys.path:
    sys.path.insert(0, str(SERVER))
LINK = "https://store.steampowered.com/news/app/1085660/view"
NEWS = {"items": [
    {"id": "9", "title": "Destiny 2: Made-up Update", "at": "2026-12-20T16:00:00Z", "url": f"{LINK}/9", "headings": []},
    {"id": "8", "title": "Monument of Triumph is Live", "at": "2026-06-09T21:19:08Z", "url": f"{LINK}/8", "headings": []},
]}
KEY = "made-up-key"
SHADOWKEEP, WITCH_QUEEN = "379405979", "2253402840"


def raw() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(gzip.decompress((HERE / "destiny2.json.gz").read_bytes()))
    return data


def table(name: str) -> dict[int, dict[str, Any]]:
    return {row["hash"]: row for row in raw()[name]}


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `upstream`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored."""
    upstream, data = part(game, "upstream"), raw()
    items = table("InventoryItem")
    gear, plugs = [i for i in items.values() if upstream.wanted(i)], {h: i for h, i in items.items() if i["itemType"] == upstream.PLUG}
    known = {"schema": upstream.SCHEMA, "version": "1.0"}
    return {
        "triumphs": {**known, **upstream.triumphs(table("PresentationNode"), table("Record"), table("Objective"))},
        "arsenal": {**known, **upstream.arsenal(gear, plugs, table("Collectible"), table("PlugSet"), table("DamageType"))},
        "lore": {**known, **upstream.lore(table("PresentationNode"), table("Record"), table("Lore"))}, "seasons": data["seasons"], "news": NEWS,
    }


def player() -> dict[str, Any]:
    """Has all of Shadowkeep's Triumphs but the last two, one of them half done, and finished The Witch Queen. Owns two Exotics, one on a character."""
    seal = [str(c["recordHash"]) for c in table("PresentationNode")[int(SHADOWKEEP)]["children"]["records"]]
    half = {"state": 4, "objectives": [{"complete": False, "progress": 5, "completionValue": 10}]}
    begun = {"state": 4, "objectives": [{"progress": 0, "completionValue": 1}]}
    records = {**{r: {"state": 67} for r in seal[:-2]}, seal[-2]: half, seal[-1]: begun, WITCH_QUEEN: {"state": 0}}
    owned = {i["displayProperties"]["name"]: str(i["collectibleHash"]) for i in table("InventoryItem").values() if "collectibleHash" in i}
    return {
        "profile": {"data": {"userInfo": {"displayName": "old", "bungieGlobalDisplayName": "Made-up Guardian"}}},
        "profileRecords": {"data": {"records": records}},
        "characterRecords": {"data": {"1": {"records": {seal[-2]: {"state": 4, "objectives": [{"progress": 1, "completionValue": 10}]}}}}},
        "profileCollectibles": {"data": {"collectibles": {owned["Sunshot"]: {"state": 0}, owned["Ace of Spades"]: {"state": 1}, "1": {"state": 0}}}},
        "characterCollectibles": {"data": {"1": {"collectibles": {owned["Synthoceps"]: {"state": 16}, owned["Sunshot"]: {"state": 1}}}}},
    }


def milestones() -> dict[str, Any]:
    """Vault of Glass has a weekly challenge, Deep Stone Crypt has none, and the third isn't a raid."""
    return {
        "1888320892": {"endDate": "2026-12-29T17:00:00Z", "activities": [{"activityHash": 1, "challengeObjectiveHashes": [5]}]},
        "541780856": {"activities": [{"activityHash": 2, "challengeObjectiveHashes": []}]}, "4253138191": {},
    }


def vendors() -> dict[str, Any]:
    ids = {i["displayProperties"]["name"]: h for h, i in table("InventoryItem").items() if i["itemType"] != 19}
    sold = [ids["Sunshot"], ids["Synthoceps"], ids["Alethonym"], 12345]
    return {"sales": {"data": {"2190858386": {"saleItems": {str(n): {"itemHash": h} for n, h in enumerate(sold)}}}}}


def stub(live: ModuleType, account: ModuleType) -> None:
    """Bungie without a network. The name `hermit` doesn't share anything, and `nobody` doesn't exist."""
    async def ask(client: object, path: str, key: str, body: dict[str, Any] | None = None) -> Any:
        if key != KEY:
            raise account.AccountError("bad_key", 409, 5)
        if body:
            if body["displayName"] == "hermit":
                raise account.AccountError("private", 403, 60)
            return [] if body["displayName"] == "nobody" else [{"membershipType": 3, "membershipId": "1", "crossSaveOverride": 0}]
        return milestones() if "Milestones" in path else vendors() if "Vendors" in path else player()

    live.ask, account.ask = ask, ask
