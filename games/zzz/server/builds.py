"""The game's own recommendations: what its equip button looks for, which skills it suggests to level, and who sets off
an agent's Additional Ability. They come from the client's tables, and nobody else's opinion is in them."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

from . import tables

GEAR, SKILLS, AGENTS, CAMPS = "EquipmentAutoTemplateTb", "AvatarSkillRecoTemplateTb", "AvatarBaseTemplateTb", "CampConstTemplateTb"
FILES = [*map(tables.path, (GEAR, SKILLS, AGENTS, CAMPS)), tables.TEXT]
SCHEMA = 1
KNOWN: dict[str, list[tables.Row]] = {
    GEAR: [
        {"agent": 1021, "first": 31000, "second": 32600, "third": 31100, "subs": [20103, 21103, 12102], "slot4": [21103, 20103],
         "slot5": [31503, 12102], "slot6": [12102], "main": [32600, 31000]},
        {"agent": 1191, "first": 33300, "second": 31000, "third": 31100, "subs": [20103, 21103, 12102], "slot4": [21103, 20103],
         "slot5": [31703, 12102], "slot6": [12102], "main": [32500, 31000], "other": [32500, 32700]},
    ],
    SKILLS: [{"agent": 1011, "first": [5, 1], "second": [0, 3], "third": [2, 6]}],
    AGENTS: [{"agent": 1021, "camp": 1, "code": "Tsubaki", "name": "Avatar_Female_Size01_Tsubaki"},
             {"agent": 1191, "camp": 2, "code": "Ellen", "name": "Avatar_Female_Size02_Ellen"}],
    CAMPS: [{"camp": 1, "name": "CampGentleHouse"}, {"camp": 2, "name": "CampVictoriaHousekeepingCo."}],
}
SPECIALTIES = ("Attack", "Stun", "Anomaly", "Support", "Defense", "Rupture", "Armorer")
CONDITION = re.compile(r"when another (.*?):", re.IGNORECASE | re.DOTALL)


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    now = tables.stamps(client, FILES)
    if tables.current(previous, now, SCHEMA):
        assert previous
        return previous
    raw = {t: tables.rows(client, t) for t in KNOWN}
    return {**normalize(raw, tables.get(client, tables.TEXT)), "stamps": now, "schema": SCHEMA}


def normalize(raw: dict[str, list[tables.Row]], text: dict[str, str]) -> dict[str, Any]:
    try:
        named = {t: tables.columns(raw[t], known) for t, known in KNOWN.items()}
        camps = {str(c["camp"]): name for c in named[CAMPS] if (name := text.get(c["name"]))}
        skills = {str(s["agent"]): [s["first"], s["second"], s["third"]] for s in named[SKILLS]}
        lower = {k.lower(): v for k, v in text.items() if "_MathSkill_Desc" in k}
        agents: dict[str, Any] = {}
        for a in named[AGENTS]:
            if a["code"]:
                # Two agents' texts go by the other of their two code names.
                ability = next((d for n in (a["code"], a["name"].split("_")[-1]) if (d := lower.get(f"{n}_mathskill_desc".lower()))), None)
                agents[str(a["agent"])] = {
                    "camp": str(a["camp"]) if str(a["camp"]) in camps else None,
                    "partners": partners(ability), "skills": skills.get(str(a["agent"])),
                }
        for g in named[GEAR]:
            aid = str(g["agent"])
            if aid in agents:  # One row is the default for anyone without their own. It recommends nothing in particular.
                agents[aid]["gear"] = {
                    "subs": strings(g["subs"]), "mains": {"4": strings(g["slot4"]), "5": strings(g["slot5"]), "6": strings(g["slot6"])},
                    "sets": pairs(g),
                }
        effects = {m[1]: [plain(v), plain(text.get(f"EquipmentSuit_{m[1]}_4_des", ""))]
                   for k, v in text.items() if (m := re.fullmatch(r"EquipmentSuit_(\d+)_2_des", k))}
    except (KeyError, TypeError, IndexError, ValueError, AttributeError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    return {"agents": agents, "camps": camps, "effects": effects}


def strings(ids: list[int]) -> list[str]:
    return [str(i) for i in ids]


def pairs(row: tables.Row) -> list[list[str]]:
    """Combinations of a 4-piece and a 2-piece. The lists name them outright. The equip button looks for one set of four and two spares."""
    out: list[list[str]] = []
    for sets in (row["main"], row["other"], [row["first"], row["second"], row["third"]]):
        out += [[str(sets[0]), str(two)] for two in sets[1:] if two and two != sets[0]]
    return [p for i, p in enumerate(out) if p not in out[:i]]


def partners(description: str | None) -> dict[str, Any] | None:
    """Who has to be in the squad for the Additional Ability, or null if the text doesn't say it the usual way."""
    found = CONDITION.search(plain(description or ""))
    if not found:
        return None
    asks = found[1]
    out = {
        "specialties": [s for s in SPECIALTIES if re.search(rf"\b{s}\b", asks)],
        "attribute": "same Attribute" in asks, "camp": bool(re.search(r"same (Attribute or )?Faction", asks)),
        "defensive": "Defensive Assist" in asks,
    }
    return out if any(out.values()) else None


def plain(text: str) -> str:
    return re.sub(r"[ \t]+", " ", re.sub(r"<[^>]+>", "", text)).strip()


def validate(data: dict[str, Any]) -> None:
    agents = data["agents"].values()
    if sum("gear" in a for a in agents) < 50 or sum(a["partners"] is not None for a in agents) < 45:
        raise SourceError("far fewer recommendations than expected")
    if any(set(a["gear"]["mains"]["4"] + a["gear"]["subs"]) & {"0"} or not a["gear"]["subs"] for a in agents if "gear" in a):
        raise SourceError("a recommendation has no stats")
    if len(data["effects"]) < 28 or len(data["camps"]) < 14:
        raise SourceError("texts are missing")
