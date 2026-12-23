"""What raising an agent costs, and what the stages that cost Battery Charge drop, both from the client's tables. They list
what a stage gives but not how much, so nothing here says how much a run brings."""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from typing import Any

import httpx

from trailnet.games import SourceError

from . import tables
from .tables import materials

AGENT, SKILL, CORE, EXP = "AvatarLevelAdvanceTemplateTb", "AvatarSkillLevelTemplateTb", "AvatarPassiveSkillTemplateTb", "AvatarLevelTemplateTb"
ENGINE, ENGINE_EXP, ENGINE_STAR = "WeaponTemplateTb", "WeaponLevelTemplateTb", "WeaponStarTemplateTb"
ITEMS, COMPOSE, CLEANUP, BOSSES = "ItemTemplateTb", "ItemComposeConfigTemplateTb", "DoubleEliteQuestTemplateTb", "BossBattleQuestTemplateTb"
SCHEMA = 1
MAX_LEVEL, SKILL_LEVELS, RANKS = 60, 12, 5
KNOWN: dict[str, list[tables.Row]] = {
    AGENT: [
        {"agent": 1021, "rank": 1, "max": 10, "cost": [[10, 24000], [100211, 4]]},
        {"agent": 1021, "rank": 4, "max": 40, "cost": [[10, 200000], [100231, 10]]},
    ],
    SKILL: [
        {"agent": 1021, "skill": 0, "level": 3, "needs": 25, "cost": [[10, 6000], [100120, 2]]},
        {"agent": 1021, "skill": 6, "level": 5, "needs": 35, "cost": [[10, 12000], [100120, 4]]},
    ],
    CORE: [
        {"agent": 1021, "needs": 25, "step": 2, "cost": [[10, 12000], [110502, 2]]},
        {"agent": 1021, "needs": 35, "step": 3, "cost": [[10, 28000], [110502, 4]]},
    ],
    EXP: [{"level": 1, "exp": 50}, {"level": 59, "exp": 55800}],
    ENGINE: [
        {"engine": 13101, "cost": "10:9600,101011:3|10:22400,101021:10|10:48000,101021:16|10:80000,101031:8|10:160000,101031:16"},
        {"engine": 14102, "cost": "10:12000,101010:4|10:28000,101020:12|10:60000,101020:20|10:100000,101030:10|10:200000,101030:20"},
    ],
    ENGINE_EXP: [{"rarity": 2, "level": 59, "rate": 92522, "exp": 22320}, {"rarity": 3, "level": 2, "rate": 3136, "exp": 120}],
    ENGINE_STAR: [
        {"rarity": 2, "star": 1, "max": 20, "main": 8922, "second": 3000}, {"rarity": 4, "star": 3, "max": 40, "main": 26766, "second": 9000},
    ],
    ITEMS: [
        {"item": 100110, "name": "Item_AvatarSkillMaterial_10_name", "rarity": 1}, {"item": 110001, "name": "Item_BigBoss001_name", "rarity": 4},
        {"item": 300001, "name": "Item_AvatarExp_01_name", "rarity": 1},
    ],
    COMPOSE: [{"item": 100120, "cost": [[100110, 3]]}, {"item": 100130, "cost": [[100120, 3]]}],
    CLEANUP: [
        {"stage": 12251001, "power": 60, "weak": [205], "sets": [31600, 32300]},
        {"stage": 12251002, "power": 60, "weak": [202, 200], "sets": [31400, 32600]},
    ],
    BOSSES: [  # Hunts and expert challenges say what they cost in different columns.
        {"stage": 12252001, "hunt": 60, "expert": 0, "drops": [[110001, 0, 0], [119, 0, 0], [301, 0, 0]]},
        {"stage": 12253008, "hunt": 0, "expert": 40, "drops": [[110502, 0, 0], [103020, 0, 0], [10, 0, 0]]},
    ],
}
FILES = [*map(tables.path, KNOWN), tables.TEXT]
ELEMENTS = {200: "Physical", 201: "Fire", 202: "Ice", 203: "Electric", 204: "Wind", 205: "Ether", 300: "Lumiflux"}
# The places of a skill in the client's lists, and in Enka's answers.
SKILLS = {"0": "Basic Attack", "2": "Dodge", "6": "Assist", "1": "Special Attack", "3": "Chain Attack"}
CORE_NODE = "5"
CREDITS = "10"
BOOKS, ENGINE_BOOKS = {"300001": 100, "300002": 600, "300003": 3000}, {"301001": 100, "301002": 600, "301003": 3000}
KINDS = (("1001", "skill"), ("1002", "promotion"), ("1010", "engine"), ("1100", "hunt"), ("1105", "expert"))
BATTERY = re.compile(r"recover 1 Battery Charge every (\d+) minutes", re.IGNORECASE)


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    now = tables.stamps(client, FILES)
    if tables.current(previous, now, SCHEMA):
        assert previous
        return previous
    raw = {t: tables.rows(client, t) for t in KNOWN}
    return {**normalize(raw, tables.get(client, tables.TEXT)), "stamps": now, "schema": SCHEMA}


def curve(rows: list[tables.Row]) -> list[int]:
    """EXP from each level to the next."""
    by = {r["level"]: r["exp"] for r in rows}
    return [int(by[level]) for level in range(1, MAX_LEVEL)]


def normalize(raw: dict[str, list[tables.Row]], text: dict[str, str]) -> dict[str, Any]:
    try:
        t = {name: tables.columns(raw[name], known) for name, known in KNOWN.items()}
        agents: dict[str, Any] = {}
        for r in t[AGENT]:
            if r["rank"] <= RANKS:
                agents.setdefault(str(r["agent"]), {"ascend": {}, "nodes": {}})["ascend"][r["rank"]] = materials(r["cost"])
        steps: dict[str, dict[str, dict[int, Any]]] = {}
        for r in t[SKILL]:
            if str(r["skill"]) in SKILLS and r["level"] < SKILL_LEVELS:
                steps.setdefault(str(r["agent"]), {}).setdefault(str(r["skill"]), {})[r["level"]] = [r["needs"], materials(r["cost"])]
        core: dict[str, dict[int, Any]] = {}
        for r in t[CORE]:
            core.setdefault(str(r["agent"]), {})[r["step"]] = [r["needs"], materials(r["cost"])]
        # The tables also have rows of test and story-only versions, which are never complete.
        agents = {k: {**v, "ascend": [v["ascend"][n] for n in range(1, RANKS + 1)]} for k, v in agents.items()
                  if len(v["ascend"]) == RANKS and set(SKILLS) <= set(steps.get(k, {})) and k in core}
        for aid, a in agents.items():
            for index, title in SKILLS.items():
                # A row says what leaving its level costs. The first level is free.
                rows = steps[aid][index]
                a["nodes"][index] = {"kind": "level", "name": title, "steps": [[0, []], *(rows[n] for n in range(1, SKILL_LEVELS))]}
            a["nodes"][CORE_NODE] = {"kind": "rank", "name": "Core Skill", "steps": [core[aid][n] for n in sorted(core[aid])]}
        engines = {}
        for r in t[ENGINE]:
            stars = [[[i, int(n)] for i, n in (part.split(":") for part in star.split(","))] for star in r["cost"].split("|")]
            if len(stars) == RANKS:
                engines[str(r["engine"])] = {"ascend": stars}
        rarities = sorted({r["rarity"] for r in t[ENGINE_EXP]})
        used = {i for c in [*agents.values(), *engines.values()] for i in materials_of(c)} | {CREDITS, *BOOKS, *ENGINE_BOOKS}
        named = {str(r["item"]): r for r in t[ITEMS] if str(r["item"]) in used}
        places: dict[str, list[str]] = {}
        costs: dict[str, set[int]] = {"hunt": set(), "expert": set()}
        for r in t[BOSSES]:
            item = str(r["drops"][0][0]) if r["drops"] else ""
            if (kind := kind_of(item)) in costs:
                costs[kind].add(r[kind])
            if item in used and (title := name(text, f"BossBattle_QuestName_{r['stage']}")):
                places.setdefault(item, []).append(title)
        items = {}
        for iid in sorted(used):
            if title := name(text, named[iid]["name"]):
                items[iid] = {"name": title, "rarity": named[iid]["rarity"] + 1, "kind": kind_of(iid), "places": places.get(iid, [])}
        cleanup = [
            {"id": str(r["stage"]), "name": title, "weak": [ELEMENTS[e] for e in r["weak"]], "sets": [str(s) for s in r["sets"]]}
            for r in t[CLEANUP] if (title := name(text, f"DoubleElite_QuestName_{r['stage']}"))
        ]
        engine_exp = {str(q + 1): curve([r for r in t[ENGINE_EXP] if r["rarity"] == q]) for q in rarities}
        return {
            "agents": agents, "engines": engines, "items": items, "cleanup": cleanup, "exp": curve(t[EXP]), "coneExp": engine_exp,
            "compose": {str(r["item"]): [str(r["cost"][0][0]), r["cost"][0][1]] for r in t[COMPOSE] if len(r["cost"]) == 1 and str(r["item"]) in used},
            "power": {"cleanup": one({r["power"] for r in t[CLEANUP]}), **{kind: one(found) for kind, found in costs.items()}},
            "secondsPerPower": 60 * int(BATTERY.findall(text["Item_Energy_des"])[-1]),
            "engineRates": {
                "level": {str(q + 1): [r["rate"] for r in sorted(t[ENGINE_EXP], key=lambda r: r["level"]) if r["rarity"] == q] for q in rarities},
                "star": {str(q + 1): [[r["main"], r["second"]] for r in sorted(t[ENGINE_STAR], key=lambda r: r["star"]) if r["rarity"] == q]
                         for q in rarities},
            },
        }
    except (KeyError, TypeError, IndexError, ValueError, AttributeError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error


def one(values: set[int]) -> int:
    if len(values) != 1:
        raise ValueError(f"expected one number, not {sorted(values)}")
    return next(iter(values))


def name(text: dict[str, str], key: str) -> str | None:
    value = re.sub(r"<[^>]+>", "", text.get(key) or "").strip()
    return value if value and "{" not in value else None


def kind_of(iid: str) -> str:
    if iid in BOOKS or iid in ENGINE_BOOKS:
        return "exp" if iid in BOOKS else "coneExp"
    if iid == CREDITS:
        return "credits"
    # Hamster Cage Passes and the like share their first digits with skill materials, but not their last ones.
    if iid.startswith("1001") and not iid.startswith(("10011", "10012", "10013")):
        return "reward"
    return next((kind for start, kind in KINDS if iid.startswith(start)), "reward")


def materials_of(cost: dict[str, Any]) -> set[str]:
    steps = [*cost["ascend"], *(m for n in cost.get("nodes", {}).values() for _, m in n["steps"])]
    return {iid for step in steps for iid, _ in step}


def validate(data: dict[str, Any]) -> None:
    if len(data["agents"]) < 55 or len(data["engines"]) < 90 or len(data["cleanup"]) < 13:
        raise SourceError("far fewer costs than expected")
    if any(len(c) != MAX_LEVEL - 1 or min(c) <= 0 for c in (data["exp"], *data["coneExp"].values())):
        raise SourceError("a level has no EXP")
    if any(len(a["nodes"]) != 6 or len(a["nodes"][CORE_NODE]["steps"]) != 6 for a in data["agents"].values()):
        raise SourceError("an agent's skills have a different shape")
    if any(not 0 < v <= 120 for v in data["power"].values()) or data["secondsPerPower"] <= 0:
        raise SourceError("a cost is out of range")
    if not {CREDITS, *BOOKS, *ENGINE_BOOKS} <= set(data["items"]):
        raise SourceError("the EXP items changed")


def shared(costs: dict[str, dict[str, Any]]) -> tuple[list[Any], dict[str, Any]]:
    """Agents of a rarity cost the same apart from which materials they use, so each cost table is published once."""
    found: dict[str, int] = {}
    who = {}
    for owner, cost in costs.items():
        ids: dict[str, int] = {}

        def swap(step: list[list[Any]], ids: dict[str, int] = ids) -> list[list[int]]:
            return [[ids.setdefault(iid, len(ids)), n] for iid, n in step]

        table = {"ascend": [swap(s) for s in cost["ascend"]]}
        if "nodes" in cost:
            table["nodes"] = {k: {**n, "steps": [[a, swap(m)] for a, m in n["steps"]]} for k, n in cost["nodes"].items()}  # type: ignore[assignment]
        who[owner] = [found.setdefault(json.dumps(table), len(found)), list(ids)]
    return [json.loads(k) for k in found], who


def build(source: dict[str, Any] | None, agents: set[str], engines: set[str], tag: Callable[[str, str, str, list[str]], Any]) -> dict[str, Any] | None:
    """`tag` is the rule of a name, from the material, its kind, the name itself, and the agents who use the material."""
    if source is None:
        return None
    users: dict[str, list[str]] = {}
    for aid, a in source["agents"].items():
        for iid in materials_of(a) if aid in agents else ():
            users.setdefault(iid, []).append(aid)
    items = {}
    for iid, i in source["items"].items():
        items[iid] = {**i, "places": [{"name": p, "req": tag(iid, i["kind"], p, users.get(iid, []))} for p in i["places"]],
                      "req": tag(iid, i["kind"], i["name"], users.get(iid, []))}
    known = {iid for iid in items}
    costs = {k: v for k, v in source["agents"].items() if k in agents and materials_of(v) <= known}
    cone_costs = {k: v for k, v in source["engines"].items() if k in engines and materials_of(v) <= known}
    agent_tables, characters = shared(costs)
    cone_tables, cones = shared(cone_costs)
    return {
        **{k: source[k] for k in ("exp", "coneExp", "compose", "power", "secondsPerPower")}, "books": BOOKS, "coneBooks": ENGINE_BOOKS,
        "expPerCredit": None, "coneExpPerCredit": None, "echoWeekly": None,
        "items": items, "tables": agent_tables, "characters": characters, "coneTables": cone_tables, "cones": cones,
    }
