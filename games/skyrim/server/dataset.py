"""The files the web half reads."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

Data = dict[str, Any]


def story(raw: Data) -> Data:
    """The quests of a chapter follow each other, unless it's `loose`. Its first ones come after what the chapter waits for."""
    chapters: list[Data] = []
    points: list[Data] = []
    for order, chapter in enumerate(raw["chapters"]):
        chapters.append({"id": chapter["id"], "title": chapter["title"], "order": order, "kind": chapter["kind"]})
        first = chapter.get("after", [])
        last: str | None = None
        for line in chapter["quests"]:
            key, _, title = line.partition(" ")
            point = {"id": key, "title": title, "kind": chapter["kind"], "chapter": chapter["id"], "order": len(points), "requires": [last] if last else first}
            points.append({**point, "any": True} if chapter.get("any") and not last else point)
            last = None if chapter.get("loose") else key
    return {"kinds": raw["kinds"], "chapters": chapters, "points": points}


def layers(content: Data, places: list[Data]) -> list[Data]:
    """Each place goes to the layer that its picture on the wiki belongs to."""
    skip = set(content["skip"])
    return [{**{k: v for k, v in layer.items() if k != "icons"},
             "points": [{k: p[k] for k in ("id", "name", "x", "y")} for p in places if p["icon"] in layer["icons"] and p["name"] not in skip]}
            for layer in content["layers"]]


def named(content: Data, holds: list[Data], places: list[Data]) -> list[Data]:
    """What the map writes out: the nine holds, their capitals and a few villages."""
    at = {p["name"]: p for p in places}
    towns = [{"name": n, "x": at[n]["x"], "y": at[n]["y"], "size": size} for key, size in (("capitals", "town"), ("towns", None)) for n in content[key] if n in at]
    return [*({**h, "size": "state"} for h in holds), *({k: v for k, v in t.items() if v is not None} for t in towns)]


def build(sources: dict[str, Data], load: Callable[[str], Any]) -> Data:
    ground, content = load("ground"), load("map")
    places = sources.get("places", {}).get("places", [])
    return {
        "map": {"land": ground["land"], "groups": content["groups"], "places": named(content, ground["holds"], places), "layers": layers(content, places)},
        "alchemy": {"ingredients": sources.get("alchemy", {}).get("ingredients", [])},
        "checklist": load("checklist"),
        "news": {"items": sources.get("news", {}).get("items", [])},
        "achievements": load("achievements"),
        "progress": story(load("quests")),
    }
