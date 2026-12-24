"""The files the web half reads."""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from trailnet.lore import Terms

from . import lore

Data = dict[str, Any]


def story(raw: Data) -> Data:
    """The missions of a chapter follow each other. A line starts after the mission it names, or after any one of several."""
    chapters: list[Data] = []
    points: list[Data] = []
    last: list[str] = []
    for order, chapter in enumerate(raw["chapters"]):
        chapters.append({"id": chapter["id"], "title": chapter["title"], "order": order, "kind": chapter["kind"]})
        lines = chapter.get("lines") or [{"after": last, "missions": chapter["missions"]}]
        for line in lines:
            after = line["after"]
            some = isinstance(after, dict)
            requires = after["any"] if isinstance(after, dict) else after if isinstance(after, list) else [after]
            for mission in line["missions"]:
                key, _, title = mission.partition(" ")
                points.append({"id": key, "title": title, "kind": chapter["kind"], "chapter": chapter["id"], "order": len(points),
                               "requires": requires, **({"any": True} if some else {})})
                requires, some = [key], False
            if "lines" not in chapter:
                last = requires
    return {"kinds": raw["kinds"], "chapters": chapters, "points": points}


def news(listed: list[Data], known: list[Data]) -> list[Data]:
    """content/updates.yaml says what each brought. One that isn't there is shown with its title alone."""
    out = []
    for n in listed:
        ours: Data = next((k for k in known if re.search(rf"\b{re.escape(k['match'])}\b", n["title"], re.IGNORECASE)), {})
        out.append({"id": n["id"], "title": ours.get("title") or n["title"], "at": n["at"], "url": n["url"], "added": ours.get("added", [])})
    return out


def build(sources: dict[str, Data], load: Callable[[str], Any]) -> Data:
    content, quests, progress = load("map"), load("quests"), story(load("quests"))
    synced: Data = {**sources.get("story", {}).get("layers", {}), **sources.get("online", {}).get("layers", {})}
    ground = sources.get("ground", {})
    missions = {p["title"]: p["id"] for p in progress["points"]}
    return {
        "map": {
            **{k: ground.get(k, "") for k in ("land", "roads", "streets", "rails")}, "groups": content["groups"], "places": content["places"],
            "layers": [{**layer, "points": synced.get(layer["id"], [])} for layer in content["layers"]],
        },
        "garage": {"vehicles": sources.get("vehicles", {}).get("vehicles", [])},
        "checklist": load("checklist"),
        "news": {"items": news(sources.get("news", {}).get("items", []), load("updates"))},
        "steam": quests["steam"],
        "entries": lore.entries(sources.get("lore", {}), load("entries"), missions, Terms(load("spoilers"))),
        "achievements": load("achievements"),
        "progress": progress,
    }
