"""Open GTA 6 Map, fbritoferreira's project on GitHub. Its data is under CC BY 4.0, and its map pictures and screenshots aren't.

Only what kind of thing is where, and what it's called, is taken. The descriptions are other people's texts and can give the story away.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Iterable
from typing import Any

import httpx

from trailnet.games import SourceError

SITE = "https://github.com/fbritoferreira/gta6"
RAW = "https://raw.githubusercontent.com/fbritoferreira/gta6/main/public/data"
SCHEMA = 1
Point = tuple[float, float]

# Which of its kinds, and types where a kind has several, make each layer, and how many there are at least. The layers are described in content/map.yaml.
LAYERS: dict[str, tuple[str, tuple[str, ...], int]] = {
    "flamingos": ("flamingo", (), 120), "cards": ("card", (), 450), "waink": ("waink", (), 100), "magazines": ("magazine", (), 150),
    "art": ("streetart", (), 100), "dives": ("underwater", (), 33),
    "meditation": ("meditation", (), 10), "treasures": ("treasure", (), 35), "hoops": ("hoop", (), 100),
    "jumps": ("stunt", (), 125), "bridges": ("bridge", (), 190), "flights": ("knife", (), 38), "base": ("basejump", ("BASE jump",), 25),
    "races": ("race", ("Race",), 40), "drones": ("drone", (), 42), "ranges": ("range", (), 14), "bret": ("bret", (), 15), "arcade": ("arcade", ("Arcade",), 25),
    "pool": ("arcade", ("Pool",), 12), "golf": ("arcade", ("Mini golf",), 3),
    "banks": ("bank", (), 22), "payday": ("payday", (), 7), "smash": ("smash", (), 34), "stores": ("store", (), 80), "gangs": ("gang", (), 39),
    "spray": ("fence", ("Pay 'n' Spray",), 15), "doubloons": ("doubloon", (), 80), "meteorites": ("meteorite", (), 300), "watches": ("watch", (), 40),
    "murals": ("mural", (), 5), "swaps": ("bookswap", (), 7), "playlists": ("playlist", (), 7),
}
# One spot has only one of these. Some were marked twice, a few metres apart.
SINGLE = ("flamingos", "dives", "hoops", "doubloons", "meteorites")
CLOSE = .35


def changed(client: httpx.Client, previous: dict[str, Any] | None, files: Iterable[str]) -> tuple[dict[str, str], dict[str, Any]] | None:
    """Downloads the files, or nothing when all of them are as they were."""
    stamps = {}
    for name in files:
        response = client.head(f"{RAW}/{name}.json")
        response.raise_for_status()
        stamps[name] = response.headers.get("etag", "").removeprefix("W/")
    if previous and previous.get("stamps") == stamps and all(stamps.values()) and previous.get("schema") == SCHEMA:
        return None
    raw = {}
    for name in stamps:
        response = client.get(f"{RAW}/{name}.json")
        response.raise_for_status()
        raw[name] = response.json()
    return stamps, raw


def fetch(client: httpx.Client, previous: dict[str, Any] | None, files: tuple[str, ...], read: Callable[[dict[str, Any]], dict[str, Any]]) -> dict[str, Any]:
    found = changed(client, previous, files)
    if found is None:
        assert previous is not None
        return previous
    return {**read(found[1]), "stamps": found[0], "schema": SCHEMA}


def fetch_markers(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    return fetch(client, previous, ("locations",), markers)


def fetch_ground(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    return fetch(client, previous, ("land", "roads", "rails"), ground)


def markers(raw: dict[str, Any]) -> dict[str, Any]:
    layers: dict[str, list[dict[str, Any]]] = {name: [] for name in LAYERS}
    try:
        for place in raw["locations"]:
            for name, (kind, types, _) in LAYERS.items():
                if place["kind"] == kind and (not types or place["type"] in types) and not (kind == "race" and place["name"].startswith("Top Fun")):
                    x, y = round(float(place["x"]), 2), round(float(place["y"]), 2)
                    layers[name].append({"id": str(place["id"]), "x": x, "y": y, "name": str(place["name"])})
    except (KeyError, TypeError, ValueError) as error:
        raise SourceError(f"the places have a new form: {error!r}") from error
    return {"layers": {name: apart(points) if name in SINGLE else points for name, points in layers.items()}}


def apart(points: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The first of each that are on one spot. New ones are added at the end, so the ones a player ticked stay."""
    kept: list[dict[str, Any]] = []
    for p in points:
        if all(math.hypot(p["x"] - q["x"], p["y"] - q["y"]) >= CLOSE for q in kept):
            kept.append(p)
    return kept


def validate_markers(value: dict[str, Any]) -> None:
    for name, (_, _, least) in LAYERS.items():
        points = value["layers"][name]
        if len(points) < least:
            raise SourceError(f"only {len(points)} in {name}")
        if any(not (150 < p["x"] < 650 and 200 < p["y"] < 800) for p in points):
            raise SourceError(f"something in {name} is off the map")
        if len({p["id"] for p in points}) < len(points) or any("/" in p["id"] for p in points):
            raise SourceError(f"the ids in {name} can't be used")


def ground(raw: dict[str, Any]) -> dict[str, Any]:
    """Outlines as SVG paths, with only the points that make a difference at the closest zoom."""
    try:
        roads: dict[str, list[list[Point]]] = {}
        for line in raw["roads"]["features"]:
            roads.setdefault(line["properties"]["kind"], []).append([(x, y) for x, y in line["geometry"]["coordinates"]])
        rings = [[(float(x), float(y)) for x, y in ring] for shape in raw["land"] for ring in shape]
        rails = [[(float(x), float(y)) for x, y in line["geometry"]["coordinates"]] for line in raw["rails"]["features"]]
        return {
            "land": path(rings, .25, closed=True), "rails": path(rails, .12),
            "roads": path(roads["highway"] + roads["main"], .12), "streets": path(roads["street"], .15),
        }
    except (KeyError, TypeError, ValueError) as error:
        raise SourceError(f"the ground has a new form: {error!r}") from error


def path(lines: list[list[Point]], within: float, closed: bool = False) -> str:
    """Steps from point to point in tenths of a unit, which is about three metres and the shortest way to write it."""
    out = []
    for line in lines:
        points = [(round(x * 10), round(y * 10)) for x, y in thin([*line, line[0]] if closed else line, within)]
        steps = [(b[0] - a[0], b[1] - a[1]) for a, b in zip(points, points[1:], strict=False) if a != b]
        if len(steps) < (3 if closed else 1):
            continue
        (x, y), way = points[0], " ".join(f"{dx / 10:g} {dy / 10:g}" for dx, dy in steps)
        out.append(f"M{x / 10:g} {y / 10:g}l{way}{'z' if closed else ''}".replace(" -", "-"))
    return "".join(out)


def thin(points: list[Point], within: float) -> list[Point]:
    """Leaves out points that are nearly on the line between their neighbours (Ramer, Douglas and Peucker)."""
    keep, open_ = {0, len(points) - 1}, [(0, len(points) - 1)]
    while open_:
        first, last = open_.pop()
        (ax, ay), (bx, by) = points[first], points[last]
        dx, dy = bx - ax, by - ay
        long = math.hypot(dx, dy)
        far, at = 0.0, 0
        for i in range(first + 1, last):
            x, y = points[i]
            off = abs(dx * (y - ay) - dy * (x - ax)) / long if long else math.hypot(x - ax, y - ay)
            if off > far:
                far, at = off, i
        if far > within:
            keep.add(at)
            open_ += [(first, at), (at, last)]
    return [points[i] for i in sorted(keep)]


def validate_ground(value: dict[str, Any]) -> None:
    for name, least in (("land", 50_000), ("roads", 15_000), ("streets", 50_000), ("rails", 1_000)):
        if len(value[name]) < least:
            raise SourceError(f"too little in {name}: {len(value[name])}")
