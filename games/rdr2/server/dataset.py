"""The files the web half reads."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

WIDTH = 176


def story(raw: dict[str, Any]) -> dict[str, Any]:
    """Main missions follow each other in the order of the list. A side mission comes after the main one it names, and its own previous part."""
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
            requires = side["after"] if isinstance(side["after"], list) else [side["after"]]
            points.append({"id": side["id"], "title": side["title"], "kind": "side", "chapter": f"{chapter['id']}-side",
                           "order": main[requires[0]]["order"] + (number + 1) / 100, "requires": requires})
    return {"kinds": raw["kinds"], "chapters": chapters, "points": points}


def reachable(area: list[str], cell: int) -> bool:
    y, x = divmod(cell >> 2, WIDTH)
    return y // 2 < len(area) and x // 2 < len(area[y // 2]) and area[y // 2][x // 2] == "#"


def build(sources: dict[str, dict[str, Any]], load: Callable[[str], Any]) -> dict[str, Any]:
    ground, content, quests = load("ground"), load("map"), load("quests")
    synced = sources.get("markers", {}).get("layers", {})
    layers = []
    for layer in content["layers"]:
        found = synced.get(layer["id"], {})
        names = layer.get("names", {})
        points = [{**p, **({"name": names[p["id"]]} if p["id"] in names else {})} for p in found.get("points", [])]
        layers.append({**{k: v for k, v in layer.items() if k != "names"}, "name": layer.get("name") or found.get("name") or layer["id"], "points": points})
    species = [
        {**s, "cells": [c for c in s["cells"] if reachable(ground["area"], c)]} for s in sources.get("wildlife", {}).get("species", [])
    ]
    return {
        "map": {"land": ground["land"], "roads": ground["roads"], "rails": ground["rails"], "late": content["late"], "groups": content["groups"],
                "places": content["places"], "layers": layers},
        "wildlife": {"species": sorted(species, key=lambda s: s["name"])},
        "checklist": load("checklist"),
        "news": {"items": [{k: n[k] for k in ("id", "title", "at", "url")} for n in sources.get("news", {}).get("items", [])]},
        "steam": quests["steam"],
        "achievements": load("achievements"),
        "progress": story(quests),
    }
