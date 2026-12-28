"""The files the web half reads."""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from trailnet_shared import steam_news

from trailnet.lore import Terms

from . import lore
from .upstream import BUNGIE

Data = dict[str, Any]
STEAM = 1085660


def story(raw: Data) -> Data:
    chapters = [{"id": c["id"], "title": c["title"], "order": n, "kind": c["kind"]} for n, c in enumerate(raw["chapters"])]
    points: list[Data] = []
    for c in raw["chapters"]:
        before: list[str] = []
        for p in c["points"]:
            points.append({"id": p["id"], "title": p["title"], "kind": c["kind"], "chapter": c["id"], "order": len(points), "requires": before})
            # Those that left the game were never a condition for each other.
            before = [] if c["kind"] == "past" else [p["id"]]
    return {"kinds": raw["kinds"], "chapters": chapters, "points": points}


def needs(req: Any) -> Data:
    return {} if req is None else {"req": req}


def picture(path: str | None) -> str | None:
    """The game's pictures have hashes for names, so they give nothing away."""
    return path.rsplit("/", 1)[-1] if path else None


def titles(data: Data, raw: Data, terms: Terms) -> Data:
    kinds = {seal: group for group, seals in raw["seals"].items() for seal in seals}
    seals = []
    for s in data.get("seals", []):
        items = [{**t, **needs(terms.req(t["name"], t["about"], *(g[0] for g in t["goals"])))} for t in s["items"]]
        seals.append({
            **{k: s[k] for k in ("id", "name", "title", "about", "record")}, "icon": picture(s["icon"]), "group": kinds.get(s["id"], "other"), "items": items,
            **({"during": raw["during"][s["id"]]} if s["id"] in raw["during"] else {}),
        })
    used = {s["group"] for s in seals}
    return {"groups": [g for g in raw["groups"] if g["id"] in used], "seals": seals}


def exotics(found: list[Data], catalysts: list[Data], seasons: Data, raw: Data, rules: Data, terms: Terms) -> list[Data]:
    weapons = [e for e in found if e["group"] in lore.WEAPONS]
    more: dict[str, Data] = {}
    for c in catalysts:
        short = raw["catalysts"].get(c["id"]) or re.sub(r" (?:Catalyst|Refit)$", "", c["name"])
        # Most are named after the whole weapon. A few leave out an article or a last word.
        match = [e for e in weapons if e["name"] == short] or [e for e in weapons if re.search(rf"\b{re.escape(short)}\b", e["name"])]
        if len(match) == 1:
            more[match[0]["id"]] = {k: c[k] for k in ("id", "about", "goals", "how")}
    out = []
    for e in found:
        since = season(e, seasons)
        catalyst = more.get(e["id"])
        out.append({
            **{k: e[k] for k in ("id", "name", "kind", "element", "group", "got", "lore")}, "from": source(e, raw), "icon": picture(e["icon"]), "since": since,
            **({"catalyst": {**catalyst, **needs(terms.req(catalyst["about"], catalyst["how"]))}} if catalyst else {}),
            "gate": rules["gates"][rules["seasons"][since]] if since in rules["seasons"] else None,
        })
    return out


def season(item: Data, seasons: Data) -> int | None:
    found: int | None = seasons.get("items", {}).get(item["id"]) or seasons.get("marks", {}).get(item["mark"])
    return found


def source(item: Data, raw: Data) -> str | None:
    return None if item["from"] in raw["unknown"] else item["from"] or None


def weapons(found: list[Data], raw: Data) -> list[Data]:
    return [{**{k: w[k] for k in ("id", "name", "kind", "element", "slot", "frame", "perks")}, "from": source(w, raw), "icon": picture(w["icon"])}
            for w in found]


def news(listed: list[Data], known: list[Data]) -> list[Data]:
    """content/updates.yaml says what each brought. One that isn't there is shown with its title alone."""
    out = []
    for n in listed:
        ours: Data = next((k for k in known if k["match"].lower() in n["title"].lower()), {})
        out.append({"id": n["id"], "title": ours.get("title") or n["title"], "at": n["at"], "url": n["url"], "added": ours.get("added", [])})
    return out


def pictures(sources: dict[str, Data]) -> list[str | None]:
    arsenal = sources.get("arsenal", {})
    return [
        *(s["icon"] for s in sources.get("triumphs", {}).get("seals", [])), *(i["icon"] for k in ("exotics", "weapons") for i in arsenal.get(k, [])),
        *(p["icon"] for p in arsenal.get("perks", {}).values()), *arsenal.get("elements", {}).values(),
    ]


def assets(sources: dict[str, Data]) -> dict[str, str]:
    return {"cover.jpg": steam_news.cover(STEAM), **{name: BUNGIE + path for path in pictures(sources) if path and (name := picture(path))}}


def build(sources: dict[str, Data], load: Callable[[str], Any]) -> Data:
    rules, seen, raw = load("spoilers"), load("titles"), load("exotics")
    terms = Terms({name: rules["gates"][gate] for name, gate in rules["terms"].items()})
    arsenal, triumphs = sources.get("arsenal", {}), sources.get("triumphs", {})
    listed = exotics(arsenal.get("exotics", []), triumphs.get("catalysts", []), sources.get("seasons", {}), raw, rules, terms)
    plot = load("story")
    return {
        "titles": titles(triumphs, seen, terms),
        "exotics": {"groups": raw["groups"], "items": [{k: v for k, v in e.items() if k not in {"gate", "lore"}} for e in listed]},
        "weapons": {
            "items": weapons(arsenal.get("weapons", []), raw),
            "perks": {n: {**p, "icon": picture(p["icon"])} for n, p in arsenal.get("perks", {}).items()},
            "elements": {n: picture(i) for n, i in arsenal.get("elements", {}).items()},
        },
        "week": load("week"),
        "proof": plot["proof"],
        "news": news(sources.get("news", {}).get("items", []), load("updates")),
        "achievements": load("achievements"),
        "progress": story(plot),
        "entries": lore.entries(sources.get("lore", {}), load("entries"), listed, terms, rules["gates"]),
    }
