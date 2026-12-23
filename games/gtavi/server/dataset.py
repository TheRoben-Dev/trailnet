"""The files the web half reads."""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any


def story(raw: dict[str, Any]) -> dict[str, Any]:
    """Main missions follow each other in the order of the list. An optional one comes after the main one it names, and any others."""
    chapters: list[dict[str, Any]] = []
    points: list[dict[str, Any]] = []
    last = None
    for order, chapter in enumerate(raw["chapters"]):
        chapters.append({"id": chapter["id"], "title": chapter["title"], "order": order, "kind": "main"})
        for line in chapter["missions"]:
            key, _, title = line.partition(" ")
            points.append({"id": key, "title": title, "kind": "main", "chapter": chapter["id"], "order": len(points), "requires": [last] if last else []})
            last = key
    main = {p["id"]: p for p in points}
    for order, chapter in enumerate(raw["chapters"]):
        if chapter.get("side"):
            chapters.append({"id": f"{chapter['id']}-side", "title": chapter["title"], "order": order, "kind": "side"})
        for number, side in enumerate(chapter.get("side", [])):
            points.append({"id": side["id"], "title": side["title"], "kind": "side", "chapter": f"{chapter['id']}-side",
                           "order": main[side["after"][0]]["order"] + (number + 1) / 100, "requires": side["after"]})
    return {"kinds": raw["kinds"], "chapters": chapters, "points": points}


def named(layer: dict[str, Any], name: str) -> str:
    """The project's name, without what the layer says already."""
    return re.sub(layer["strip"], " ", name, flags=re.IGNORECASE).strip(" :-") or layer["name"] if "strip" in layer else name


def build(sources: dict[str, dict[str, Any]], load: Callable[[str], Any]) -> dict[str, Any]:
    content, quests = load("map"), load("quests")
    synced, ground = sources.get("markers", {}).get("layers", {}), sources.get("ground", {})
    layers = []
    for layer in content["layers"]:
        spots = synced.get(layer["id"], [])
        points = [{"id": p["id"], "x": p["x"], "y": p["y"], **({} if "one" in layer else {"name": named(layer, p["name"])})} for p in spots]
        layers.append({**{k: v for k, v in layer.items() if k != "strip"}, "points": points})
    return {
        "map": {
            **{k: ground.get(k, "") for k in ("land", "roads", "streets", "rails")}, "groups": content["groups"], "places": content["places"], "layers": layers,
        },
        "checklist": load("checklist"),
        "updates": {"items": load("updates")},
        "achievements": load("achievements"),
        "progress": story(quests),
    }
