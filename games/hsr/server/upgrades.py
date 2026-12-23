"""What raising a character costs. The materials come with StarRailRes; levels, synthesis and Trailblaze Power per run
come from Dimbreath/turnbasedgamedata. Neither says how much a run drops, so nothing here does."""

from __future__ import annotations

import json
import re
import time
from collections.abc import Callable
from typing import Any

import httpx

from trailnet.games import SourceError

from .quests import API

RAW = "https://gitlab.com/Dimbreath/turnbasedgamedata/-/raw"
TABLES = (
    "ExpType", "AvatarExpItemConfig", "EquipmentExpType", "EquipmentExpItemConfig", "CocoonConfig", "FarmElementConfig",
    "ItemComposeConfig", "ConstValueCommon",
)
PAUSE = 2.0  # Seconds between files. GitLab limits how fast they may be read.
SCHEMA = 1
MAX_LEVEL = 80
MATERIAL = re.compile(r"11\d{4}")
# The traces a player levels, by their place in the tree. The numbers are the client's own.
LEVELED = {
    "Point01": "Basic ATK", "Point02": "Skill", "Point03": "Ultimate", "Point04": "Talent", "Point19": "Memosprite Skill",
    "Point20": "Memosprite Talent", "Point22": "Elation Skill",
}
PLACES = {"Calyx": "calyx", "Stagnant Shadow": "shadow", "Echo of War": "echo"}
KINDS = {"TracePath": "trace", "CommonMonsterDrop": "enemy", "AvatarExp": "exp", "EquipmentExp": "coneExp", "Virtual": "credits"}
BOOKS = ("211", "212", "213", "221", "222", "223")
CREDITS = "2"


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    response = client.get(f"{API}/commits", params={"per_page": 1, "path": "ExcelOutput"})
    response.raise_for_status()
    commit = response.json()[0]["id"]
    if previous and previous.get("commit") == commit and previous.get("schema") == SCHEMA:
        return previous
    tables = {}
    for name in TABLES:
        time.sleep(PAUSE)
        r = client.get(f"{RAW}/{commit}/ExcelOutput/{name}.json", timeout=180)
        r.raise_for_status()
        tables[name] = r.json()
    return {**normalize(tables), "commit": commit, "schema": SCHEMA}


def normalize(tables: dict[str, list[Any]]) -> dict[str, Any]:
    try:
        def curve(table: str, key: str, group: int) -> list[int]:
            """EXP from each level to the next, up to the highest level a player can reach."""
            rows = {r["Level"]: r.get("Exp") for r in tables[table] if r[key] == group}
            return [int(rows[level]) for level in range(1, MAX_LEVEL)]

        const = {c["ConstValueName"]: c["Value"] for c in tables["ConstValueCommon"]}
        cones = tables["EquipmentExpItemConfig"]
        compose = {}
        for f in tables["ItemComposeConfig"]:
            if f["FuncType"] == "Compose" and MATERIAL.fullmatch(str(f["ItemID"])) and len(f["MaterialCost"]) == 1:
                compose[str(f["ItemID"])] = [str(f["MaterialCost"][0]["ItemID"]), f["MaterialCost"][0]["ItemNum"]]

        def cost(rows: list[Any]) -> int:
            found = {r["StaminaCost"] for r in rows}
            if len(found) != 1:
                raise ValueError(f"runs of one kind cost {sorted(found)}")
            return int(found.pop())

        cocoon = {t: [c for c in tables["CocoonConfig"] if c["CocoonType"] == t] for t in ("TYPE_NORMAL", "TYPE_WEEK")}
        weekly = {c["MaxChallengeCnt"] for c in cocoon["TYPE_WEEK"]}
        if len(weekly) != 1:
            raise ValueError("bosses have different weekly limits")
        return {
            # Every character uses group 1. Groups 1 to 3 of light cones are their rarities, 3 to 5 stars.
            "exp": curve("ExpType", "TypeID", 1), "books": {str(b["ItemID"]): b["Exp"] for b in tables["AvatarExpItemConfig"]},
            "expPerCredit": const["Exp_SoftCoin_Cost"]["IntValue"],
            "coneExp": {str(g + 2): curve("EquipmentExpType", "ExpType", g) for g in (1, 2, 3)},
            "coneBooks": {str(b["ItemID"]): b["ExpProvide"] for b in cones},
            "coneExpPerCredit": min(b["ExpProvide"] / b["CoinCost"] for b in cones),
            "compose": compose,
            "power": {"calyx": cost(cocoon["TYPE_NORMAL"]), "shadow": cost(tables["FarmElementConfig"]), "echo": cost(cocoon["TYPE_WEEK"])},
            "echoWeekly": weekly.pop(), "secondsPerPower": const["Stamina_Auto_Recover_Interval"]["IntValue"],
        }
    except (KeyError, TypeError, IndexError, ValueError, AttributeError, ZeroDivisionError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error


def validate(data: dict[str, Any]) -> None:
    curves = [data["exp"], *data["coneExp"].values()]
    if any(len(c) != MAX_LEVEL - 1 or min(c) <= 0 for c in curves):
        raise SourceError("a level has no EXP")
    if set(data["books"]) | set(data["coneBooks"]) != set(BOOKS):
        raise SourceError("the EXP items changed")
    if len(data["compose"]) < 40:
        raise SourceError("far fewer synthesis recipes than expected")
    if any(not 0 < v <= 120 for v in data["power"].values()) or data["expPerCredit"] <= 0 or data["secondsPerPower"] <= 0:
        raise SourceError("a cost is out of range")


def amounts(materials: list[dict[str, Any]]) -> list[list[Any]]:
    return [[m["id"], m["num"]] for m in materials]


def costs(raw: dict[str, Any], cid: str, trees: list[str]) -> dict[str, Any]:
    """The materials of each ascension, and of each level of each trace that costs any."""
    nodes = {}
    for tree in trees:
        node = raw["character_skill_trees"].get(tree)
        # Characters with an enhanced kit list a second tree, which costs the same and shares the levels of the first.
        if not node or not tree.startswith(cid) or not any(lv["materials"] for lv in node["levels"]):
            continue
        suffix, leveled = tree[len(cid):], node["max_level"] > 1
        kind = "level" if leveled else "stat" if any(lv["properties"] for lv in node["levels"]) else "ability"
        nodes[suffix] = {
            "kind": kind, "steps": [[lv["promotion"], amounts(lv["materials"])] for lv in node["levels"]],
            **({"name": LEVELED.get(node["anchor"], node["name"] or "Trace")} if leveled else {}),
        }
    return {"ascend": [amounts(p) for p in raw["character_promotions"][cid]["materials"] if p], "nodes": nodes}


def items(raw: dict[str, Any], used: set[str]) -> dict[str, Any]:
    out = {}
    for iid in sorted(used | {CREDITS, *BOOKS}):
        i = raw["items"][iid]
        places = [p for c in i["come_from"] if (p := place(c))]
        kind = KINDS.get(i["sub_type"]) or next((PLACES[p.split(":")[0]] for p in places), "reward")
        out[iid] = {"name": i["name"], "rarity": i["rarity"], "kind": kind, "places": places}
    return out


def place(text: str) -> str | None:
    """The source writes places in three ways: "Calyx (X)", "Calyx: X" and "Calyx X"."""
    kind = next((k for k in PLACES if text.startswith(k)), None)
    name = re.sub(r'["\u201c\u201d]', "", text[len(kind):]).strip(": ") if kind else ""
    name = name[1:-1] if name.startswith("(") and name.endswith(")") and name.count("(") == 1 else name
    return f"{kind}: {re.sub(r'\s+', ' ', name)}" if name and name != "Golden" else None


def materials_of(cost: dict[str, Any]) -> set[str]:
    steps = [*cost["ascend"], *(m for n in cost.get("nodes", {}).values() for _, m in n["steps"])]
    return {iid for step in steps for iid, _ in step}


def shared(all_costs: dict[str, dict[str, Any]]) -> tuple[list[Any], dict[str, Any]]:
    """Most characters cost the same apart from which materials they use, so each cost table is published once."""
    tables: dict[str, int] = {}
    who = {}
    for owner, cost in all_costs.items():
        ids: dict[str, int] = {}

        def swap(step: list[list[Any]], ids: dict[str, int] = ids) -> list[list[int]]:
            return [[ids.setdefault(iid, len(ids)), n] for iid, n in step]

        table = {"ascend": [swap(s) for s in cost["ascend"]]}
        if "nodes" in cost:
            table["nodes"] = {k: {**n, "steps": [[a, swap(m)] for a, m in n["steps"]]} for k, n in cost["nodes"].items()}  # type: ignore[assignment]
        key = json.dumps(table)
        who[owner] = [tables.setdefault(key, len(tables)), list(ids)]
    return [json.loads(k) for k in tables], who


def build(levels: dict[str, Any] | None, resources: dict[str, Any], rules: dict[str, Any],
          tag: Callable[[str], Any], closed: str) -> dict[str, Any] | None:
    """`tag` is the rule of a place. An item follows the rule for its id, or else opens with the first place that has it."""
    if levels is None or "items" not in resources:
        return None
    found = {}
    for iid, i in resources["items"].items():
        spots = [{"name": p, "req": tag(p)} for p in i["places"]]
        rule = next((v for k, v in rules["items"].items() if iid.startswith(k)), None)
        if rule is not None:
            req = None if rule == "open" else rule
        else:
            req = closed if not spots else None if any(s["req"] is None for s in spots) else {"any": [s["req"] for s in spots]}
        found[iid] = {**i, "places": spots, "req": req}
    tables, characters = shared({k: c["costs"] for k, c in resources["characters"].items() if "twin" not in c})
    cone_tables, cones = shared({k: {"ascend": c["ascend"]} for k, c in resources["lightCones"].items()})
    known = {k: levels[k] for k in ("exp", "books", "expPerCredit", "coneExp", "coneBooks", "coneExpPerCredit", "power", "echoWeekly", "secondsPerPower")}
    compose = {k: v for k, v in levels["compose"].items() if k in found and v[0] in found}
    return {**known, "compose": compose, "items": found, "tables": tables, "characters": characters, "coneTables": cone_tables, "cones": cones}
