"""The files the web half reads."""

from __future__ import annotations

import re
from collections.abc import Callable
from pathlib import PurePosixPath
from typing import Any
from urllib.parse import quote

from trailnet_shared import steam_news

from trailnet.lore import Terms, every

from . import lore
from .upstream import PICTURES, short

Data = dict[str, Any]


def story(raw: Data) -> Data:
    chapters = [{"id": c["id"], "title": c["title"], "order": n, "kind": c["kind"]} for n, c in enumerate(raw["chapters"])]
    listed = [(c, q) for c in raw["chapters"] for q in c["quests"]]
    points = [
        {"id": q["id"], "title": q["title"], "kind": c["kind"], "chapter": c["id"], "order": n, "requires": q.get("after", [])}
        for n, (c, q) in enumerate(listed)
    ]
    return {"kinds": raw["kinds"], "chapters": chapters, "points": points}


class Rules:
    """What a name gives away: by the place it's in, by the words in it, or because content/spoilers.yaml lists it."""

    def __init__(self, raw: Data):
        self.raw, self.terms = raw, Terms(raw["terms"])

    def place(self, name: str, system: str, quests: list[str]) -> Any:
        return every(*quests, self.raw["systems"].get(system), self.raw["places"].get(name), self.terms.req(name, system))

    def drop(self, name: str) -> Any:
        """A part goes by the thing it belongs to."""
        whole = next((r for i, r in self.raw["items"].items() if name == i or name.startswith(f"{i} ")), None)
        return every(whole, self.terms.req(name))

    def item(self, i: Data) -> Any:
        return every(self.raw["items"].get(i["name"]), self.raw["groups"].get(i["group"]), self.terms.req(i["name"]))


def needs(req: Any) -> Data:
    return {} if req is None else {"req": req}


def chart(names: Data, codex: Data, rules: Rules, keys: dict[str, str]) -> dict[str, Data]:
    """Every place with a name. The codex knows more about each, and the other list gets new places sooner."""
    out: dict[str, Data] = {}
    regions = codex.get("regions", {})
    for tag in {**regions, **names.get("nodes", {})}:
        if tag.startswith("/"):
            continue
        known = regions.get(tag)
        name, system = (known["name"], known["system"]) if known else names["nodes"][tag]
        if tag.endswith("Junction"):
            system = tag.split("To")[0]
        quests = [keys[q] for q in known["quests"] if q in keys] if known else []
        out[tag] = {"name": name, "system": system, "exp": known["exp"] if known else 0, **needs(rules.place(name, system, quests)),
                    # A place that asks for one quest proves that quest.
                    **({"proves": quests[0]} if len(quests) == 1 else {})}
    return out


def dropping(data: Data, nodes: dict[str, Data], rules: Rules, points: list[Data]) -> Data:
    """The drop table, with what has to be finished for a place or a thing next to it, by number and by name."""
    there = {(n["system"], n["name"]): n.get("req") for n in nodes.values()}
    titles = {p["title"]: p["id"] for p in points}
    places: dict[str, Any] = {}
    for number, text in enumerate(data["places"]):
        spot = re.match(r"([^/]+)/(.+?) \(", text)
        req = every(there.get((spot[1], spot[2])) if spot else None, rules.raw["systems"].get(spot[1]) if spot else None, rules.terms.req(text),
                    # Some shops sell a thing only after a quest, and name it.
                    titles.get(re.sub(r"^.*, (?:Complete|Unlock through) | \(Quest\)$", "", text)))
        if req is not None:
            places[str(number)] = req
    names = {n: r for n in data["items"] if (r := rules.drop(n)) is not None}
    return {"modified": data["modified"], "places": data["places"], "items": data["items"], "ahead": {"places": places, "items": names}}


def picture(i: Data) -> str | None:
    return f"{i['id']}{PurePosixPath(i['image']).suffix.lower()}" if i.get("image") else None


def everything(items: list[Data], extra: Data) -> list[Data]:
    found, ids = [*items], {i["id"] for i in items}
    for more in extra["extra"]:
        if (key := short(more["type"])) not in ids:
            each = more.get("each", 200 if more["group"] in {"frame", "companion"} else 100)
            found.append({
                "id": key, "name": more["name"], "group": more["group"], "kind": "", "each": each, "cap": 30, "rank": 0, "tags": [], "parts": [],
                "prime": more["name"].endswith(" Prime"), "vaulted": False, "credits": None, "since": None, "wiki": None, "image": None,
            })
    return found


def mastery(items: list[Data], extra: Data, codex: Data, drops: Data, rules: Rules) -> Data:
    dojo, vendors, lines = set(codex.get("dojo", [])), codex.get("vendors", {}), extra["from"]
    by_name = {name: line for line in lines["items"] for name in line["names"]}
    out = []
    for i in everything(items, extra):
        parts, dropped = components(i, drops)
        ways = [{"text": lines["market"].format(credits=f"{i['credits']:,}")}] if i["credits"] and i["id"] not in dojo else []
        ways += [{"text": lines["dojo"]}] if i["id"] in dojo else []
        ways += [lines["tags"][t] for t in i["tags"]]
        ways += [lines["vendors"][v] for v in dict.fromkeys(vendors.get(i["id"], [])) if v in lines["vendors"]]
        if i["name"] in by_name:
            ways.append({k: v for k, v in by_name[i["name"]].items() if k != "names"})
        out.append({
            **{k: i[k] for k in ("id", "name", "group", "kind", "each", "cap", "rank", "since", "wiki")}, "image": picture(i),
            **{k: True for k in ("prime", "vaulted") if i[k]}, **({"gone": True} if i["name"] in extra["gone"] else {}),
            "parts": parts, "dropped": dropped, "ways": ways, **needs(rules.item(i)),
        })
    return {"groups": extra["groups"], "items": out, "skills": extra["skills"]}


def components(i: Data, drops: Data) -> tuple[list[Data], str | None]:
    """What it's built from, each with its name in the drop table, and that of the thing as a whole."""
    table = drops.get("items", {})

    def listed(*names: str) -> str | None:
        return next((n for n in names if n in table), None)

    parts: dict[str, Data] = {}
    for p in i["parts"]:
        if (seen := parts.get(p["name"])) is not None:
            seen["count"] += p["count"]
            continue
        found = listed(f"{i['name']} {p['name']} Blueprint", f"{i['name']} {p['name']}") if "item" not in p else None
        parts[p["name"]] = {**p, **({"drop": found} if found else {})}
    # Parts made for this alone come first, then what is gathered anywhere.
    return sorted(parts.values(), key=lambda p: (p["name"] != "Blueprint", "drop" not in p and "item" not in p)), listed(i["name"])


# Headings that name a kind of thing and nothing from the story.
PLAIN = re.compile(r"New (Gameplay|Game Modes?|Damage Types?|Enemies|Weapons|Missions?|Quests?|Mods|Arcanes|Augments|Companions?)")
FRAME = re.compile(r"(?:\d+(?:st|nd|rd|th)|New) Warframe: (.+)")


def news(listed: list[Data], items: list[Data], rules: Rules, last: str) -> list[Data]:
    """What each update says is new. A name we have no rule for waits for the newest quest."""
    known = {i["name"]: i for i in items}
    out = []
    for n in listed:
        added = []
        for text in n["headings"]:
            frame = FRAME.fullmatch(text)
            if PLAIN.fullmatch(text):
                added.append({"text": text})
            elif frame and frame[1] in known:
                added.append({"text": text, **needs(rules.item(known[frame[1]]))})
            elif frame or text.startswith("New "):
                added.append({"text": text, "req": last})
        out.append({**{k: n[k] for k in ("id", "title", "at", "url")}, "added": added, **needs(rules.terms.req(n["title"]))})
    return out


def assets(sources: dict[str, Data]) -> dict[str, str]:
    items = sources.get("items", {}).get("items", [])
    return {"cover.jpg": steam_news.cover(230410), **{name: f"{PICTURES}/{quote(i['image'])}" for i in items if (name := picture(i))}}


def build(sources: dict[str, Data], load: Callable[[str], Any]) -> Data:
    quests, extra = load("quests"), load("mastery")
    rules = Rules(load("spoilers"))
    items, codex, names = sources.get("items", {}).get("items", []), sources.get("codex", {}), sources.get("nodes", {})
    nodes = chart(names, codex, rules, quests["keys"])
    progress = story(quests)
    drops = sources.get("drops") or {"modified": None, "places": [], "items": {}}
    return {
        "mastery": mastery(items, extra, codex, drops, rules) if items else {"groups": extra["groups"], "items": [], "skills": extra["skills"]},
        "nodes": {"nodes": nodes, **{k: names.get(k, {}) for k in ("missions", "modifiers", "bosses")}},
        "drops": dropping(drops, nodes, rules, progress["points"]),
        "proof": {"operator": quests["operator"], "steam": quests["steam"]},
        "news": news(sources.get("news", {}).get("items", []), items, rules, [p["id"] for p in progress["points"] if p["kind"] == "main"][-1]),
        "achievements": load("achievements"),
        "progress": progress,
        "entries": lore.entries(codex, load("entries"), items, rules.terms),
    }
