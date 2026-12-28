"""Combines the synced sources with the content in this repository into the files the app reads."""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any

from . import achievements, lore, news, upgrades, warps

log = logging.getLogger("trailnet.sync")
CLOSED = "!untagged"  # Not a progress point, so nothing with it is ever shown by default.


def build(inputs: dict[str, dict[str, Any]], load: Callable[[str], Any]) -> dict[str, Any]:
    quests = inputs.get("quests") or load("quests")
    resources, builds = inputs.get("resources"), inputs.get("builds")
    spoilers, farming, rules, materials = load("spoilers"), load("farming"), load("news"), load("upgrades")
    points = {p["id"] for p in quests["points"]}
    texts = load("entries")
    check_tags(spoilers, farming, rules, materials, points, lore.tags(texts))
    files: dict[str, Any] = {
        "progress": {"points": quests["points"], "chapters": quests["chapters"], "kinds": quests["kinds"]},
        "rates": load("rates"),
    }
    manual = banners(load("banners") or [])
    if resources is None:
        # Without the game's own names there is nothing to show, but progress, guides and the calculator work.
        roster: dict[str, Any] = {"gameVersion": None, "characters": {}, "cones": {}, "sets": {}, "missing": []}
        return files | {"roster": roster, "news": notices(inputs, rules, roster, quests),
                        "banners": warps.banners(manual, inputs.get("news"), roster, news.newest(quests)),
                        "gear": {"relics": {}, "main": {}, "sub": {}, "properties": {}}, "builds": {}, "activities": [], "upgrades": None}

    released = (builds or {}).get("released", {})
    overrides = load("builds") or {}
    recommended = recommendations(builds or {"characters": {}}, resources, overrides)
    characters = {}
    for cid, c in resources["characters"].items():
        characters[cid] = {**{k: v for k, v in c.items() if k != "costs"}, "req": character_tag(cid, spoilers)}
    announced = [a for a in load("announced") if moment(a["from"]) <= datetime.now(UTC)]
    missing = []
    basic = {k: v for k, v in released.items() if not k.endswith("b1")}
    for cid in sorted(({a["id"] for a in announced} | set(basic)) - set(characters)):
        entry = basic.get(cid) or next(a for a in announced if a["id"] == cid)
        missing.append(cid)
        characters[cid] = {
            "name": entry["name"], "path": entry["path"], "element": entry["element"], "rarity": entry["rarity"],
            "base": None, "traces": None, "partial": True, "req": character_tag(cid, spoilers),
        }
    signature: dict[str, list[Any]] = {}
    for cid, b in recommended.items():
        if b["cone"]:
            signature.setdefault(b["cone"], []).append(characters.get(cid.removesuffix("b1"), {}).get("req", CLOSED))
    cones = {}
    for cid, cone in resources["lightCones"].items():
        owners = signature.get(cid, [])
        gated = cone["rarity"] == 5 and owners and all(owners)
        cones[cid] = {**{k: v for k, v in cone.items() if k != "ascend"}, **({"req": {"any": owners}} if gated else {})}
    sets = {}
    for sid, s in resources["sets"].items():
        places = [{"name": p, "req": place_tag(p, farming)} for p in s["places"]]
        req = spoilers["sets"].get(sid, None if s["kind"] == "planar" else next((p["req"] for p in places), CLOSED))
        if s["kind"] == "planar" and sid not in spoilers["sets"]:
            req = CLOSED
        sets[sid] = {**s, "places": places, "req": None if req == "open" else req}
    roster = {"gameVersion": resources["gameVersion"], "characters": characters, "cones": cones, "sets": sets, "missing": missing}
    if "lore" in inputs:
        files["entries"] = lore.entries(inputs["lore"], texts, quests, characters, sets, rules["terms"], lambda t: None if t == "open" else t)
    if "achievements" in inputs:
        files["achievements"] = achievements.build(inputs["achievements"], load("achievements"), roster, quests, rules["terms"])
    return files | {
        "roster": roster, "news": notices(inputs, rules, roster, quests),
        "banners": warps.banners(manual, inputs.get("news"), roster, news.newest(quests)),
        "gear": {k: resources[k] for k in ("relics", "main", "sub", "properties")},
        "builds": recommended,
        "activities": activities(inputs.get("activities"), resources, farming),
        "upgrades": upgrades.build(inputs.get("upgrades"), resources, materials, lambda p: place_tag(p, farming), CLOSED),
    }


def notices(inputs: dict[str, Any], rules: dict[str, Any], roster: dict[str, Any], quests: dict[str, Any]) -> dict[str, Any] | None:
    return news.build(inputs["news"], rules, roster, quests) if "news" in inputs else None


def activities(data: dict[str, Any] | None, resources: dict[str, Any], farming: dict[str, Any]) -> list[dict[str, Any]]:
    """What a team can be picked for. A cycle that hasn't started, or a place without a known name, is left out."""
    if data is None:
        return []
    now = datetime.now(UTC)
    out: list[dict[str, Any]] = []
    for mode, about in farming["endgame"].items():
        started = [c for c in data["cycles"].get(mode, []) if moment(c["from"]) <= now]
        if started:
            c = started[-1]
            out.append({"id": mode, "kind": "endgame", "name": about["name"], "req": about["req"],
                        "from": c["from"], "to": c["to"], "stages": c["stages"]})
    for f in data["farmed"]:
        if f["kind"] == "echo":
            names = [resources["echoes"][i] for i in f["items"] if i in resources.get("echoes", {})]
        else:
            sets = [resources["sets"].get(i[1:-1], {"places": []}) for i in f["items"]]  # 81174 stands for set 117.
            names = [p for s in sets for p in s["places"] if p.startswith("Cavern of Corrosion")]
        if names and f["weak"]:
            out.append({"id": f["id"], "kind": f["kind"], "name": names[0], "req": place_tag(names[0], farming), "listed": f["listed"],
                        "stages": [{"stage": 0, "sides": [f["weak"]]}]})
    return out


def moment(value: Any) -> datetime:
    if isinstance(value, date) and not isinstance(value, datetime):
        value = datetime(value.year, value.month, value.day)
    result: datetime = value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
    return result if result.tzinfo else result.replace(tzinfo=UTC)


def character_tag(cid: str, spoilers: dict[str, Any]) -> Any:
    table = spoilers["characters"]
    tag = table["ids"].get(cid, table["prefixes"].get(cid[:2], CLOSED))
    return None if tag == "open" else tag


def place_tag(place: str, farming: dict[str, Any]) -> Any:
    tag = next((v for k, v in farming["places"].items() if k in place), CLOSED)
    return None if tag == "open" else tag


def leaves(req: Any) -> list[str]:
    if isinstance(req, str):
        return [] if req == "open" else [req]
    if isinstance(req, dict) and len(req) == 1 and next(iter(req)) in {"all", "any"}:
        return [x for r in next(iter(req.values())) for x in leaves(r)] or ["(empty rule)"]
    return [f"(malformed: {req!r})"]


def check_tags(spoilers: dict[str, Any], farming: dict[str, Any], rules: dict[str, Any], materials: dict[str, Any],
               points: set[str], texts: dict[str, dict[str, Any]]) -> None:
    for what, table in texts.items():
        for name, req in table.items():
            for leaf in leaves(req):
                if leaf not in points:
                    log.error("spoiler tag for %s %s points to %s, which is not a mission; it stays hidden", what, name, leaf)
    tables = (spoilers["characters"]["ids"], spoilers["characters"]["prefixes"], spoilers["sets"], farming["places"], rules["terms"],
              materials["items"],
              {k: v["req"] for k, v in farming["endgame"].items()})
    for table in tables:
        for name, req in table.items():
            for leaf in leaves(req):
                if leaf not in points:
                    log.error("spoiler tag for %s points to %s, which is not a mission; it stays hidden", name, leaf)


def banners(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [{**b, "from": moment(b["from"]).isoformat(), "to": moment(b["to"]).isoformat()} for b in items]


def recommendations(builds: dict[str, Any], resources: dict[str, Any], overrides: dict[str, Any]) -> dict[str, Any]:
    by_name = {s["name"]: sid for sid, s in resources["sets"].items()}

    def resolve(entry: dict[str, Any]) -> dict[str, Any] | None:
        sets = [by_name.get(n) for n in entry["names"]]
        if None in sets:
            return None  # Newer than our data. Leaving it out beats naming a set we can't describe.
        out = {"sets": sets, "alternative": entry["alternative"]}
        if entry.get("pairStats"):
            out["pairs"] = [
                sid for sid, s in resources["sets"].items()
                if s["kind"] == "relic" and s["bonus"] and set(entry["pairStats"]) & set(s["bonus"][0])
            ]
            if len(out["pairs"]) < 2:
                return None
            out["pairStats"] = entry["pairStats"]
        return out

    result = {}
    for cid, b in builds["characters"].items():
        variants = [
            {**v, "sets": [s for e in v["sets"] if (s := resolve(e))], "planars": [s for e in v["planars"] if (s := resolve(e))]}
            for v in b["variants"]
        ]
        result[cid] = {**b, "variants": variants}
    for cid, changes in overrides.items():
        result[cid] = {**result.get(cid, {"variants": [], "cone": None}), **changes, "overridden": True}
    return result
