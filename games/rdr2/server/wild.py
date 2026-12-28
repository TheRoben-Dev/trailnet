"""Turns RDOMap's files into what the map and the wildlife finder need."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

from .upstream import changed, spot

SCHEMA = 1
WIDTH, HEIGHT = 176, 144
# Our own ids, so an address or a saved tick doesn't depend on RDOMap's names.
COLLECTIBLES = {
    "sp_dino_bones": "bones", "sp_dreamcatchers": "dreamcatchers", "sp_rock_carvings": "carvings", "sp_graves": "graves",
    "sp_wilderness_chests": "chests", "sp_crayfish_holes": "crayfish", "sp_alligator_eggs": "eggs",
}
ORCHID = "sp_orchid_"
KINDS = {"animals": "animal", "birds": "bird", "fish": "fish"}


def fetch_markers(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    found = changed(client, previous, SCHEMA, {"collectibles": "data/singleplayer.json", "sights": "data/discoverables.json", "text": "langs/en.json"})
    if found is None:
        return previous or {}
    stamps, raw = found
    return {**markers(raw), "stamps": stamps, "schema": SCHEMA}


def fetch_wildlife(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    found = changed(client, previous, SCHEMA, {
        "spawns": "data/animal_spawns.json", "species": "data/hm.json", "plants": "data/plants.json", "text": "langs/en.json",
    })
    if found is None:
        return previous or {}
    stamps, raw = found
    return {**wildlife(raw), "stamps": stamps, "schema": SCHEMA}


def readable(key: str) -> str:
    return re.sub(r"\d+$", "", key).replace("_", " ").strip().capitalize()


def place(points: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Names a marker after its position when the source has no number for it, so a tick survives a new order."""
    out: dict[str, dict[str, Any]] = {}
    for point in points:
        x, y = spot(point)
        key = point.get("id") or f"{round(x * 10)}-{round(y * 10)}"
        while key in out:
            key += "b"
        out[key] = {"id": key, "x": x, "y": y, **({"name": point["name"]} if point.get("name") else {})}
    return list(out.values())


def markers(raw: dict[str, Any]) -> dict[str, Any]:
    try:
        text, layers = raw["text"], {}
        for group in raw["collectibles"]:
            key, points = group["key"], []
            for p in group["locations"]:
                number = re.search(r"_(\d+)$", p["text"])
                name = text.get(f"singleplayer.{p['text']}.name", "")
                own = number or key == "sp_graves"
                points.append({**p, "id": (number[1].lstrip("0") if number else p["text"].rsplit("_", 1)[1]) if own else None,
                               "name": name.removesuffix(" Bone Location") if key in ("sp_dino_bones", "sp_graves") else None})
            if key in COLLECTIBLES:
                layers[COLLECTIBLES[key]] = {"points": place(points)}
            elif key.startswith(ORCHID):
                name = text[f"singleplayer.{group['locations'][0]['text']}.name"]
                layers[f"orchid-{key.removeprefix(ORCHID).replace('_', '-')}"] = {"name": name, "points": place(points)}
        for group in raw["sights"]:
            if group["key"] == "discoverable":
                layers["sights"] = {"points": place([
                    {**p, "id": p["name"].removeprefix("discoverable_").replace("_", "-"), "name": readable(p["name"].removeprefix("discoverable_"))}
                    for p in group["locations"]])}
            elif group["key"] == "sp_legendaries":
                for layer, prefix in (("legends", "animal_legendary_"), ("legend-fish", "animal_fish_")):
                    layers[layer] = {"points": place([
                        {**p, "id": p["name"].removeprefix(prefix).replace("_", "-")} for p in group["locations"] if p["name"].startswith(prefix)])}
        return {"layers": layers}
    except (KeyError, TypeError, ValueError, IndexError) as error:
        raise SourceError(f"RDOMap's collectibles changed shape: {error!r}") from error


def cells(points: list[dict[str, Any]]) -> list[int]:
    """How often something was recorded in each square of one unit, as `square * 4 + level`, with level 3 for the busiest."""
    count: dict[int, int] = {}
    for p in points:
        x, y = spot(p)
        if 0 <= x < WIDTH and 0 <= y < HEIGHT:
            at = int(y) * WIDTH + int(x)
            count[at] = count.get(at, 0) + 1
    most = max(count.values(), default=1)
    return [at * 4 + (3 if n * 2 >= most else 2 if n * 5 >= most else 1) for at, n in sorted(count.items())]


def wildlife(raw: dict[str, Any]) -> dict[str, Any]:
    try:
        text, out = raw["text"], []
        for group in raw["species"]:
            for s in group["data"]:
                points = [p for name in s.get("groups", []) for p in raw["spawns"].get(name, [])] + s.get("data", [])
                name = " - ".join(part.strip() for part in text[f"menu.cmpndm.{s['key']}"].split(" - ")).replace("Racoon", "Raccoon")
                species, _, variety = name.partition(" - ")
                out.append({"id": s["key"].removeprefix("animal_").replace("_", "-"), "kind": KINDS[group["key"]],
                            "name": f"{species} ({variety})" if variety else species, "cells": cells(points)})
        for plant in raw["plants"]:
            if plant["key"] != "harrietum":  # Only in Red Dead Online.
                name = text[f"map.plants.{plant['key']}.name"].replace("Bulbrush", "Bulrush")
                out.append({"id": plant["key"].replace("_", "-"), "kind": "plant", "name": name, "cells": cells(plant["locations"])})
        return {"species": out}
    except (KeyError, TypeError, ValueError, IndexError) as error:
        raise SourceError(f"RDOMap's wildlife changed shape: {error!r}") from error


def validate_markers(data: dict[str, Any]) -> None:
    layers = data["layers"]
    for name, least in {"bones": 30, "dreamcatchers": 20, "carvings": 10, "graves": 9, "legends": 16, "legend-fish": 13, "sights": 40, "chests": 60}.items():
        if len(layers.get(name, {}).get("points", [])) < least:
            raise SourceError(f"fewer than {least} {name}")
    for name, layer in layers.items():
        if not all(0 <= p["x"] <= WIDTH and 0 <= p["y"] <= HEIGHT for p in layer["points"]):
            raise SourceError(f"{name} are outside the map")


def validate_wildlife(data: dict[str, Any]) -> None:
    kinds = [s["kind"] for s in data["species"] if s["cells"]]
    for kind, least in {"animal": 50, "bird": 30, "fish": 10, "plant": 25}.items():
        if kinds.count(kind) < least:
            raise SourceError(f"fewer than {least} kinds of {kind} with a place")
