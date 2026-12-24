"""The ground of the map, drawn from the game's own road network.

DurtyFree's data dumps list every point that traffic drives along, and the rails. The roads are those points joined up. No source with a usable
license has the coast, so the land is what lies near something on it, with the lanes that boats take cut out. The page says that it's an estimate.
"""

from __future__ import annotations

import io
import json
import math
import zipfile
from collections import defaultdict
from collections.abc import Iterable
from typing import Any

import httpx

from trailnet.games import SourceError

SITE = "https://github.com/DurtyFree/gta-v-data-dumps"
RAW = "https://raw.githubusercontent.com/DurtyFree/gta-v-data-dumps/master"
SCHEMA = 1
Point = tuple[float, float]

# A map unit is 20 metres. The middle of the game's own grid is at 200, 410.
METRES, LEFT, TOP = 20, 4000, 8200
WIDTH, HEIGHT = 420, 610
# Squares for the outline, three units wide, and how far from a road the land reaches, in squares.
CELL, REACH = 3, 3.2
# The middle of the Alamo Sea. Every other gap in the land is a mountain without roads.
LAKE = (262, 208)


def spot(x: float, y: float) -> Point:
    """Units to the right and down."""
    return round((x + LEFT) / METRES, 2), round((TOP - y) / METRES, 2)


def inside(p: Point) -> bool:
    """On the mainland. The snow town of the prologue and the island of a heist in GTA Online lie far outside."""
    return 0 <= p[0] <= WIDTH and 0 <= p[1] <= HEIGHT


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    stamps = {}
    for name in ("nodes.zip", "traintracks.json"):
        response = client.head(f"{RAW}/{name}")
        response.raise_for_status()
        stamps[name] = response.headers.get("etag", "").removeprefix("W/")
    if previous and previous.get("stamps") == stamps and all(stamps.values()) and previous.get("schema") == SCHEMA:
        return previous
    files = {name: client.get(f"{RAW}/{name}") for name in stamps}
    for response in files.values():
        response.raise_for_status()
    try:
        with zipfile.ZipFile(io.BytesIO(files["nodes.zip"].content)) as pack:
            info = pack.getinfo("nodes.json")
            if info.file_size > 400_000_000:
                raise SourceError("the road network is far larger than it was")
            cells = json.loads(pack.read(info))
    except (KeyError, zipfile.BadZipFile, ValueError) as error:
        raise SourceError(f"the road network has a new form: {error!r}") from error
    return {**ground(network(cells), files["traintracks.json"].json()), "stamps": stamps, "schema": SCHEMA}


def network(cells: list[dict[str, Any]]) -> dict[str, list[tuple[Point, Point]]]:
    """Every stretch between two points once, by what kind of road it is."""
    out: dict[str, list[tuple[Point, Point]]] = {"roads": [], "streets": [], "water": []}
    seen: set[tuple[Point, Point]] = set()
    try:
        for cell in cells:
            for node in cell["Nodes"]:
                a = spot(node["Position"]["X"], node["Position"]["Y"])
                for way in node["ConnectedNodes"] or []:
                    other = way["Node"]
                    b = spot(other["Position"]["X"], other["Position"]["Y"])
                    if a == b or (b, a) in seen or (a, b) in seen or not (inside(a) and inside(b)):
                        continue
                    seen.add((a, b))
                    small = node["IsBackroad"] or other["IsBackroad"] or node["IsGravelRoad"] or not node["IsValidForGps"]
                    kind = "water" if node["IsOnWater"] or other["IsOnWater"] else "streets" if small else "roads"
                    out[kind].append((a, b))
    except (KeyError, TypeError, ValueError) as error:
        raise SourceError(f"the road network has a new form: {error!r}") from error
    return out


def ground(net: dict[str, list[tuple[Point, Point]]], tracks: list[dict[str, Any]]) -> dict[str, Any]:
    try:
        rails = [[p for n in track["Nodes"] if inside(p := spot(n["Position"]["X"], n["Position"]["Y"]))] for track in tracks]
    except (KeyError, TypeError, ValueError) as error:
        raise SourceError(f"the rails have a new form: {error!r}") from error
    rails = [line for line in rails if len(line) > 60]
    dry = [p for stretch in net["roads"] + net["streets"] for p in stretch] + [p for line in rails for p in line]
    return {
        "land": path(outline(dry, [p for stretch in net["water"] for p in stretch]), .5, closed=True),
        "roads": path(chains(net["roads"]), .15), "streets": path(chains(net["streets"]), .2), "rails": path(rails, .15),
    }


def chains(stretches: Iterable[tuple[Point, Point]]) -> list[list[Point]]:
    """Joins stretches into long lines, from crossing to crossing."""
    near: dict[Point, list[Point]] = defaultdict(list)
    for a, b in stretches:
        near[a].append(b)
        near[b].append(a)
    used: set[frozenset[Point]] = set()
    lines = []
    for start in sorted(near, key=lambda p: (len(near[p]) == 2, p)):
        for step in near[start]:
            if frozenset((start, step)) in used:
                continue
            line = [start]
            before, at = start, step
            while True:
                used.add(frozenset((before, at)))
                line.append(at)
                ahead = [n for n in near[at] if frozenset((at, n)) not in used]
                if len(near[at]) != 2 or not ahead:
                    break
                before, at = at, ahead[0]
            lines.append(line)
    return lines


def outline(dry: list[Point], wet: list[Point]) -> list[list[Point]]:
    """The edge of what's near a road, as rings, with one more for the lake."""
    columns, rows = WIDTH // CELL + 8, HEIGHT // CELL + 8
    far = [[REACH + 1.0] * columns for _ in range(rows)]

    def mark(points: Iterable[Point], reach: float, sea: bool) -> None:
        span = math.ceil(reach)
        for x, y in {(round(x / CELL * 2) / 2, round(y / CELL * 2) / 2) for x, y in points}:
            for row in range(max(1, int(y) + 4 - span), min(rows - 1, int(y) + 6 + span)):
                for column in range(max(1, int(x) + 4 - span), min(columns - 1, int(x) + 6 + span)):
                    away = math.hypot(column - 4 - x, row - 4 - y)
                    if sea:
                        if away < reach:
                            far[row][column] = max(far[row][column], REACH + (reach - away))
                    else:
                        far[row][column] = min(far[row][column], away)

    mark(dry, REACH + 1, sea=False)
    mark(wet, 1.4, sea=True)
    rings = [ring for ring in contours(far, REACH) if area(ring) > 14]
    shores = [[((x - 4) * CELL, (y - 4) * CELL) for x, y in soften(ring)] for ring in rings]
    return [s for s in shores if not any(o is not s and within(s[0], o) for o in shores) or within(LAKE, s)]


def within(p: Point, ring: list[Point]) -> bool:
    crossed = False
    for (ax, ay), (bx, by) in zip(ring, [*ring[1:], ring[0]], strict=True):
        if (ay > p[1]) != (by > p[1]) and p[0] < ax + (p[1] - ay) * (bx - ax) / (by - ay):
            crossed = not crossed
    return crossed


def contours(grid: list[list[float]], level: float) -> list[list[Point]]:
    """Marching squares: the lines where the grid passes `level`, closed."""
    follow: dict[Point, Point] = {}

    def cut(ax: int, ay: int, bx: int, by: int) -> Point:
        a, b = grid[ay][ax], grid[by][bx]
        t = min(.98, max(.02, (level - a) / (b - a)))
        return ax + (bx - ax) * t, ay + (by - ay) * t

    for y in range(len(grid) - 1):
        for x in range(len(grid[0]) - 1):
            ins = [grid[j][i] <= level for i, j in ((x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1))]
            corners = ((x, y), (x + 1, y), (x + 1, y + 1), (x, y + 1))
            enter = [cut(*sorted((corners[k], corners[(k + 1) % 4]))[0], *sorted((corners[k], corners[(k + 1) % 4]))[1])
                     for k in range(4) if not ins[k] and ins[(k + 1) % 4]]
            leave = [cut(*sorted((corners[k], corners[(k + 1) % 4]))[0], *sorted((corners[k], corners[(k + 1) % 4]))[1])
                     for k in range(4) if ins[k] and not ins[(k + 1) % 4]]
            follow.update(zip(leave, enter, strict=True))
    rings = []
    while follow:
        first, at = follow.popitem()
        ring = [first]
        while at != first:
            ring.append(at)
            at = follow.pop(at)
        rings.append(ring)
    return rings


def area(ring: list[Point]) -> float:
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, [*ring[1:], ring[0]], strict=True))) / 2


def soften(ring: list[Point]) -> list[Point]:
    """Rounds the corners that the squares leave."""
    for _ in range(3):
        ring = [((a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4)
                for a, b, c in zip([ring[-1], *ring[:-1]], ring, [*ring[1:], ring[0]], strict=True)]
    return ring


def path(lines: list[list[Point]], slack: float, closed: bool = False) -> str:
    """SVG path data in steps of a tenth of a unit, which is two metres."""
    out = []
    for line in lines:
        points = [(round(x * 10), round(y * 10)) for x, y in thin([*line, line[0]] if closed else line, slack)]
        steps = [(b[0] - a[0], b[1] - a[1]) for a, b in zip(points, points[1:], strict=False) if a != b]
        if len(steps) < (3 if closed else 1):
            continue
        (x, y), way = points[0], " ".join(f"{dx / 10:g} {dy / 10:g}" for dx, dy in steps)
        out.append(f"M{x / 10:g} {y / 10:g}l{way}{'z' if closed else ''}".replace(" -", "-"))
    return "".join(out)


def thin(points: list[Point], slack: float) -> list[Point]:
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
        if far > slack:
            keep.add(at)
            open_ += [(first, at), (at, last)]
    return [points[i] for i in sorted(keep)]


def validate(value: dict[str, Any]) -> None:
    for name, least in (("land", 2_000), ("roads", 40_000), ("streets", 40_000), ("rails", 1_000)):
        if len(value[name]) < least:
            raise SourceError(f"too little in {name}: {len(value[name])}")
