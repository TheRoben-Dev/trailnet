"""Combines the synced sources with the content in this repository into the files the app reads."""

from __future__ import annotations

import logging
import re
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any

from trailnet_shared import notices

from . import achievements, lore, upgrades, warps

log = logging.getLogger("trailnet.sync")
Data = dict[str, Any]


def build(inputs: dict[str, Data], load: Callable[[str], Any]) -> Data:
    quests = inputs.get("quests") or load("quests")
    resources, builds, costs = inputs.get("resources"), inputs.get("builds") or {}, inputs.get("upgrades")
    spoilers, rules, overrides = load("spoilers"), load("news"), load("builds") or {}
    newest = notices.newest(quests)
    texts = load("entries")
    check_tags(spoilers, rules, {p["id"] for p in quests["points"]}, lore.tags(texts))
    files: Data = {
        "progress": {"points": quests["points"], "chapters": quests["chapters"], "kinds": quests["kinds"]}, "rates": load("rates"),
    }
    board = inputs.get("news")
    version = max(notices.releases(board), key=lambda v: [int(n) for n in v.split(".")], default=None) if board else None
    roster: Data = {"gameVersion": version, "characters": {}, "cones": {}, "sets": {}}
    gear: Data = {"discs": {}, "properties": {}, "rates": None}
    if resources is not None:
        # Without the game's own names there is nothing to show, but progress, guides and the calculator work.
        roster |= roster_of(resources, builds, costs, spoilers, newest)
        gear |= {"discs": resources["discs"], "properties": resources["properties"], "rates": costs["engineRates"] if costs else None}
    manual = [{**b, "from": moment(b["from"]).isoformat(), "to": moment(b["to"]).isoformat()} for b in load("banners") or []]
    names = {a["name"]: aid for aid, a in roster["characters"].items()}

    def boss(item: str, kind: str, title: str, users: list[str]) -> Any:
        """A boss and its material open with the first agent who needs it. A name also waits for whoever it mentions."""
        table = spoilers["bosses"]
        if kind not in table["after"]:
            return None
        theirs = [agent_tag(u, spoilers, newest) for u in users]
        rule = table["items"].get(item) or (table["after"][kind] if None in theirs else {"any": sorted(set(theirs)) or [newest]})
        said = [r for word, r in table["names"].items() if word in title]
        said += [r for who, aid in names.items() if re.search(rf"\b{re.escape(who)}\b", title) and (r := agent_tag(aid, spoilers, newest))]
        return {"all": [table["after"][kind], rule, *said]}

    if "lore" in inputs:
        files["entries"] = lore.entries(
            inputs["lore"], texts, roster["characters"], roster["sets"], rules["terms"], lambda t: None if t == "open" else t)
    if resources is not None and "achievements" in inputs:
        files["achievements"] = achievements.build(inputs["achievements"], load("achievements"), roster, quests, rules["terms"])
    return files | {
        "roster": roster, "gear": gear, "builds": recommendations(builds, roster, overrides),
        "news": notices.build(board, rules, roster, quests) if board else None,
        "banners": warps.banners(manual, board, roster, newest),
        "activities": [{**c, "kind": "cleanup", "req": None} for c in costs["cleanup"]] if costs else [],
        "upgrades": upgrades.build(costs, set(roster["characters"]), set(roster["cones"]), boss) if resources else None,
    }


def roster_of(resources: Data, builds: Data, costs: Data | None, spoilers: Data, newest: str) -> Data:
    camps = builds.get("camps", {})
    characters = {}
    for aid, a in resources["agents"].items():
        camp = builds.get("agents", {}).get(aid, {}).get("camp")
        characters[aid] = {
            **{k: v for k, v in a.items() if k not in ("images", "cone")}, "cone": a["cone"],
            "camp": camps.get(camp) if camp else None, "req": agent_tag(aid, spoilers, newest),
        }
    owners: dict[str, list[Any]] = {}
    for a in characters.values():
        if a["cone"]:
            owners.setdefault(a["cone"], []).append(a["req"])
    cones = {}
    for eid, e in resources["engines"].items():
        reqs = owners.get(eid, [])
        gated = e["rarity"] == 5 and reqs and all(reqs)  # Shown with the first of its agents.
        cones[eid] = {**{k: v for k, v in e.items() if k != "image"}, **({"req": {"any": reqs}} if gated else {})}
    stages: dict[str, list[str]] = {}
    for c in (costs or {}).get("cleanup", []):
        for sid in c["sets"]:
            stages.setdefault(sid, []).append(c["id"])
    sets = {}
    for sid, s in resources["sets"].items():
        rule = spoilers["sets"].get(sid, newest)
        sets[sid] = {"name": s["name"], "bonus": s["bonus"], "effects": builds.get("effects", {}).get(sid, []), "stages": stages.get(sid, []),
                     "req": None if rule == "open" else rule}
    return {"characters": characters, "cones": cones, "sets": sets}


def agent_tag(aid: str, spoilers: Data, newest: str) -> Any:
    rule = spoilers["characters"].get(aid, newest)
    return None if rule == "open" else rule


def recommendations(builds: Data, roster: Data, overrides: Data) -> Data:
    """What the game recommends for each agent we know. A set or stat we can't name is left out."""
    out: Data = {}
    for aid in roster["characters"]:
        entry = builds.get("agents", {}).get(aid) or {}
        found = {"partners": entry.get("partners"), "skills": entry.get("skills"), **(entry.get("gear") or {}), **overrides.get(aid, {})}
        if "sets" in found:
            found["sets"] = [p for p in found["sets"] if all(s in roster["sets"] for s in p)]
        if aid in overrides:
            found["overridden"] = True
        if any(found.values()):
            out[aid] = found
    return out


def moment(value: Any) -> datetime:
    if isinstance(value, date) and not isinstance(value, datetime):
        value = datetime(value.year, value.month, value.day)
    result: datetime = value if isinstance(value, datetime) else datetime.fromisoformat(str(value))
    return result if result.tzinfo else result.replace(tzinfo=UTC)


def leaves(req: Any) -> list[str]:
    if isinstance(req, str):
        return [] if req == "open" else [req]
    if isinstance(req, dict) and len(req) == 1 and next(iter(req)) in {"all", "any"}:
        return [x for r in next(iter(req.values())) for x in leaves(r)] or ["(empty rule)"]
    return [f"(malformed: {req!r})"]


def check_tags(spoilers: Data, rules: Data, points: set[str], texts: Data) -> None:
    bosses = spoilers["bosses"]
    for table in (spoilers["characters"], spoilers["sets"], bosses["after"], bosses["names"], bosses["items"], rules["terms"], *texts.values()):
        for name, req in table.items():
            for leaf in leaves(req):
                if leaf not in points:
                    log.error("spoiler tag for %s points to %s, which is not a part of the story; it stays hidden", name, leaf)
