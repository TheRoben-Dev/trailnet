"""Parts of the real sources as they were on 2026-12-23: 48 of the 816 items, their drops, and every place. The game's lore texts are its own, so
made-up ones stand in for them. The profile and the live data are made up too, in the form the game's servers use."""

from __future__ import annotations

import gzip
import json
import sys
import time
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent / "fixtures"
SERVER = HERE.parents[4] / "server"
if str(SERVER) not in sys.path:
    sys.path.insert(0, str(SERVER))
# The titles and some headings of one real update, and an invented one that is named after a place from the story.
NEWS = {"items": [
    {"id": "9", "title": "Update 99: Return to Höllvania", "at": "2026-12-20T16:00:00Z",
     "url": "https://store.steampowered.com/news/app/230410/view/9", "headings": []},
    {"id": "8", "title": "Warframe: Tau - Free Update Available Now", "at": "2026-12-09T16:00:00Z", "url": "https://store.steampowered.com/news/app/230410/view/8",
     "headings": ["Awaken To A New System", "67th Warframe: Madeupname", "New Warframe: Volt", "New Faction: The Haulers", "New Game Modes", "Packs & Merch"]},
]}
MADE_UP = "0123456789abcdef01234567"


def raw() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(gzip.decompress((HERE / "warframe.json.gz").read_bytes()))
    return data


def part(game: Any, name: str) -> Any:
    """A module inside the loaded game package, such as `upstream`."""
    return sys.modules[f"{game.server.build.__module__.rsplit('.', 1)[0]}.{name}"]


def inputs(game: Any) -> dict[str, Any]:
    """What a sync would have stored."""
    upstream, data = part(game, "upstream"), raw()
    return {
        "items": {"schema": upstream.SCHEMA, "version": "1.0", "items": upstream.items(data["items"])}, "drops": upstream.drops(data["drops"], data["info"]),
        "nodes": upstream.nodes(data["nodes"]), "codex": {"schema": upstream.SCHEMA, "version": "1.0", **upstream.codex(data["codex"])}, "news": NEWS,
    }


def world(now: float | None = None) -> dict[str, Any]:
    """Missions that are running at `now`, one that has ended, and one that hasn't begun."""
    now = time.time() if now is None else now

    def at(minutes: float) -> dict[str, Any]:
        return {"$date": {"$numberLong": str(int((now + minutes * 60) * 1000))}}

    def mission(number: int, node: str, kind: str, tier: int, start: float, end: float, **more: Any) -> dict[str, Any]:
        times = {"Activation": at(start), "Expiry": at(end)}
        return {"_id": {"$oid": f"{number:024x}"}, **times, "Node": node, "MissionType": kind, "Modifier": f"VoidT{tier}", **more}

    storm = {"_id": {"$oid": f"{99:024x}"}, "Activation": at(-20), "Expiry": at(70), "Node": "CrewBattleNode512", "ActiveMissionTier": "VoidT1"}
    return {
        "Time": int(now), "VoidStorms": [storm],
        "ActiveMissions": [
            mission(1, "SolNode2", "MT_EXTERMINATION", 1, -30, 42), mission(2, "SolNode58", "MT_DEFENSE", 1, -10, 95, Hard=True),
            mission(3, "SolNode82", "MT_CAPTURE", 2, -50, 8), mission(4, "SolNode216", "MT_SURVIVAL", 3, -5, 110),
            mission(5, "SolNode81", "MT_RESCUE", 4, -40, 25),
            mission(6, "SolNode743", "MT_MOBILE_DEFENSE", 5, -9, 64), mission(7, "SolNode717", "MT_SURVIVAL", 6, -9, 64),
            mission(8, "SolNode72", "MT_INTEL", 4, -120, -1), mission(9, "SolNode50", "MT_RESCUE", 2, 5, 80),
        ],
        "Sorties": [{"Boss": "SORTIE_BOSS_KRIL", "Activation": at(-300), "Expiry": at(1140), "Variants": [
            {"missionType": "MT_SABOTAGE", "modifierType": "SORTIE_MODIFIER_LOW_ENERGY", "node": "SolNode113"},
            {"missionType": "MT_RESCUE", "modifierType": "SORTIE_MODIFIER_VIRAL", "node": "SolNode300"},
            {"missionType": "MT_MOBILE_DEFENSE", "modifierType": "SORTIE_MODIFIER_ARMOR", "node": "SolNode59"}]}],
        "LiteSorties": [{"Boss": "SORTIE_BOSS_AMAR", "Activation": at(-3000), "Expiry": at(6000), "Missions": [
            {"missionType": "MT_INTEL", "node": "SolNode16"}, {"missionType": "MT_EXCAVATE", "node": "SolNode11"},
            {"missionType": "MT_ASSASSINATION", "node": "SolNode99"}]}],
        "VoidTraders": [{"Activation": at(-600), "Expiry": at(2200), "Character": "Baro'Ki Teel", "Node": "PlutoHUB", "Manifest": [
            {"ItemType": "/Lotus/StoreItems/Weapons/VoidTrader/PrismaSkana", "PrimePrice": 510, "RegularPrice": 175000},
            {"ItemType": "/Lotus/StoreItems/Types/StoreItems/Packages/MadeUpPack", "PrimePrice": 100, "RegularPrice": 50000}]}],
    }


def profile() -> dict[str, Any]:
    """An invented player: two frames and a few weapons, most of the way to Neptune, and one quest behind them."""
    xp = {
        "/Lotus/Powersuits/Excalibur/Excalibur": 900000, "/Lotus/Powersuits/Volt/Volt": 400000, "/Lotus/Weapons/Tenno/Rifle/Rifle": 450000,
        "/Lotus/Weapons/Grineer/Bows/GrnBow/GrnBowWeapon": 800000, "/Lotus/Weapons/Tenno/Pistol/Pistol": 5000, "/Lotus/Types/MadeUp/Unknown": 100,
    }
    nodes = [{"Tag": "SolNode27", "Completes": 3}, {"Tag": "SolNode27", "Completes": 1, "Tier": 1}, {"Tag": "SolNode2", "Completes": 1},
             {"Tag": "SolNode128", "Completes": 0}, {"Tag": "EarthToMarsJunction", "Completes": 1}, {"Tag": "SolNode450", "Completes": 2}]
    return {"Results": [{
        "AccountId": {"$oid": MADE_UP}, "DisplayName": "MadeUp\ue000", "PlayerLevel": 4,
        "LoadOutInventory": {"XPInfo": [{"ItemType": k, "XP": v} for k, v in xp.items()]},
        "Missions": nodes, "PlayerSkills": {"LPP_SPACE": 10, "LPS_PILOTING": 3, "LPS_GUNNERY": 2}, "UnlockedOperator": False,
    }]}
