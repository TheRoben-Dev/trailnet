"""Mar-7th/StarRailRes: characters, light cones, relics, stats and images."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

from . import upgrades

RAW = "https://raw.githubusercontent.com/Mar-7th/StarRailRes/master"
FILES = (
    "characters", "character_promotions", "character_skill_trees", "light_cones", "light_cone_promotions", "light_cone_ranks",
    "relic_sets", "relics", "relic_main_affixes", "relic_sub_affixes", "paths", "elements", "properties", "items",
)
SLOTS = {"HEAD": "head", "HAND": "hands", "BODY": "body", "FOOT": "feet", "NECK": "sphere", "OBJECT": "rope"}
TRAILBLAZER = "{NICKNAME}"
SCHEMA = 4  # Raise this when the normalized shape changes, so data saved by an older version is fetched again.


def get(client: httpx.Client, path: str) -> Any:
    response = client.get(f"{RAW}/{path}")
    response.raise_for_status()
    return response.json()


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    info = get(client, "info.json")
    if previous and previous["timestamp"] == info["timestamp"] and previous.get("schema") == SCHEMA:
        return previous
    raw = {name: get(client, f"index_new/en/{name}.json") for name in FILES}
    return normalize(raw, info)


def places(come_from: list[str]) -> list[str]:
    """Where a set drops, from its item entry. Crafting works for every set, so it is left out."""
    found = [re.sub(r"\s+", " ", re.sub(r'["\u201c\u201d]', "", p)).strip() for p in come_from if "Synthesizer" not in p]
    return [re.sub(r"^(Cavern of Corrosion|Divergent Universe):? ", r"\1: ", p) for p in found]


def curve(promotions: list[dict[str, Any]]) -> list[dict[str, list[float]]]:
    """One entry per ascension: stat name to [base, growth per level]."""
    return [{k: [v["base"], v["step"]] for k, v in p.items() if k != "taunt"} for p in promotions]


def normalize(raw: dict[str, Any], info: dict[str, Any]) -> dict[str, Any]:
    paths, elements = raw["paths"], raw["elements"]
    try:
        characters = {}
        for cid, c in raw["characters"].items():
            path = paths[c["path"]]["name"]
            name = f"Trailblazer • {path}" if c["name"] == TRAILBLAZER else c["name"]
            traces: dict[str, list[Any]] = {}
            for tree in c["skill_trees"]:
                node = raw["character_skill_trees"].get(tree)
                if node and node["max_level"] == 1:
                    for prop in node["levels"][0]["properties"]:
                        traces[tree] = [prop["type"], prop["value"]]
            characters[cid] = {
                "name": name, "path": path, "element": elements[c["element"]]["name"], "rarity": c["rarity"],
                "base": curve(raw["character_promotions"][cid]["values"]), "traces": traces,
                "costs": upgrades.costs(raw, cid, c["skill_trees"]),
            }
        for cid, c in characters.items():
            same = [o for o in characters.values() if o["name"] == c["name"] and o["path"] != c["path"]]
            if same and cid != min(k for k, v in characters.items() if v["name"] == c["name"]):
                c["alt"] = True
            if cid.startswith("80") and int(cid) % 2 == 0:
                c["twin"] = str(int(cid) - 1)  # The two Trailblazers are the same character in every way that matters.
        for c in characters.values():
            if c.pop("alt", False):
                c["name"] = f"{c['name']} • {c['path']}"
        cones = {
            cid: {
                "name": c["name"], "path": paths[c["path"]]["name"], "rarity": c["rarity"],
                "base": curve(raw["light_cone_promotions"][cid]["values"]),
                "ascend": [upgrades.amounts(p) for p in raw["light_cone_promotions"][cid]["materials"] if p],
                "stats": [{p["type"]: p["value"] for p in rank} for rank in raw["light_cone_ranks"][cid]["properties"]],
            }
            for cid, c in raw["light_cones"].items()
        }
        sets = {
            sid: {
                "name": s["name"], "kind": "planar" if sid.startswith("3") else "relic", "effects": s["desc"],
                "bonus": [{p["type"]: p["value"] for p in level} for level in s["properties"]],
                "places": places(raw["items"].get(f"8{sid}4", {}).get("come_from", [])),
            }
            for sid, s in raw["relic_sets"].items()
        }
        echoes = {
            iid: found[0] for iid, i in raw["items"].items()
            if (found := [p for p in places(i.get("come_from") or []) if p.startswith("Echo of War: ")]) and len(found) == 1
        }
        used = {i for c in characters.values() for i in upgrades.materials_of(c["costs"])}
        items = upgrades.items(raw, used | {i for c in cones.values() for i in upgrades.materials_of(c)})
        relics = {
            rid: {"set": r["set_id"], "slot": SLOTS[r["type"]], "rarity": r["rarity"], "name": r["name"],
                  "main": r["main_affix_id"], "sub": r["sub_affix_id"], "max": r["max_level"]}
            for rid, r in raw["relics"].items()
        }
        main = {
            gid: {a: [v["property"], v["base"], v["step"]] for a, v in g["affixes"].items()}
            for gid, g in raw["relic_main_affixes"].items()
        }
        sub = {
            gid: {a: [v["property"], v["base"], v["step"]] for a, v in g["affixes"].items()}
            for gid, g in raw["relic_sub_affixes"].items()
        }
    except (KeyError, TypeError, IndexError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    return {
        "gameVersion": ".".join(info["version"].split(".")[:2]), "timestamp": info["timestamp"], "schema": SCHEMA,
        "characters": characters, "lightCones": cones, "sets": sets, "echoes": echoes, "items": items, "relics": relics, "main": main, "sub": sub,
        "properties": {p: {"name": v["name"], "percent": v["percent"]} for p, v in raw["properties"].items()},
    }


def validate(data: dict[str, Any]) -> None:
    if len(data["characters"]) < 80 or len(data["lightCones"]) < 120 or len(data["sets"]) < 50:
        raise SourceError("far fewer entries than expected")
    if {c["path"] for c in data["characters"].values()} - {c["path"] for c in data["lightCones"].values()}:
        raise SourceError("a path has characters but no light cones")
    five = [r for r in data["relics"].values() if r["rarity"] == 5]
    if {r["slot"] for r in five} != set(SLOTS.values()) or {r["set"] for r in five} - set(data["sets"]):
        raise SourceError("relics and sets don't match")


def assets(inputs: dict[str, Any]) -> dict[str, str]:
    """Every game image TrailNet shows. This and `images.ts` are the only places that know about images."""
    data = inputs.get("resources") or {}
    files = {f"character/{c}.png": f"{RAW}/icon/character/{c}.png" for c in data.get("characters", {})}
    files |= {f"preview/{c}.png": f"{RAW}/image/character_preview/{c}.png" for c in data.get("characters", {})}
    files |= {f"cone/{c}.png": f"{RAW}/icon/light_cone/{c}.png" for c in data.get("lightCones", {})}
    files |= {f"set/{s}.png": f"{RAW}/icon/relic/{s}.png" for s in data.get("sets", {})}
    files |= {f"item/{i}.png": f"{RAW}/icon/item/{i}.png" for i in data.get("items", {})}
    return files
