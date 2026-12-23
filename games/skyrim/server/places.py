"""Where things are. The wiki has seven maps with a marker for each place, all laid over parts of one picture, so they join into one."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

from .wiki import slug, texts

WIDTH, HEIGHT = 160.0, 113.8
PARTS = ("East", "North", "North East", "North West", "South", "South East", "West")
MARKER = re.compile(
    r"\|overlay(\d+) = (.*?)\n\|overlay\1top = \{\{MapRatio\|(-?[\d.]+).*?"
    r"\n\|overlay\1left = \{\{MapRatio\|(-?[\d.]+)(.*?)(?=\n\|overlay\d+ =|\Z)", re.DOTALL,
)
Data = dict[str, Any]


def fetch(client: httpx.Client, _: Data | None) -> Data:
    return places(texts(client, titles="|".join(f"Template:Skyrim Map/{p}" for p in PARTS)))


def number(text: str, name: str) -> float:
    found = re.search(rf"\|{name}\s*=\s*(-?[\d.]+)", text)
    if not found:
        raise SourceError(f"a map has no {name}")
    return float(found[1])


def places(pages: dict[str, str]) -> Data:
    """Each map shows its part of the picture at its own size. `icon` is what the wiki draws there."""
    out: dict[tuple[str, int, int], Data] = {}
    for title in sorted(pages):
        text = pages[title]
        size, top, left = (number(text, n) for n in ("cropbSize", "cropoTop", "cropoLeft"))
        for _, name, down, right, rest in MARKER.findall(text):
            icon, wide = re.search(r"popupimage = (\S+)", rest), re.search(r"popupimagewidth = (\d+)", rest)
            half = float(wide[1] if wide else 22) / 2
            name = name.replace("_", " ").strip()
            x, y = ((at + float(px) + half) / size * WIDTH for at, px in ((left, right), (top, down)))
            # Two maps overlap a little, and then both have the place, at the same spot.
            place = {"id": slug(name), "name": name, "x": round(x, 1), "y": round(y, 1), "icon": icon[1] if icon else ""}
            out.setdefault((slug(name), round(x / 3), round(y / 3)), place)
    return {"places": merged(list(out.values()))}


def merged(found: list[Data]) -> list[Data]:
    """One of each. Rounding can still have split a place, and a name can be there twice by mistake."""
    kept: list[Data] = []
    for p in found:
        if not any(q["id"] == p["id"] and abs(q["x"] - p["x"]) < 3 and abs(q["y"] - p["y"]) < 3 for q in kept):
            kept.append({**p, "id": p["id"] if all(q["id"] != p["id"] for q in kept) else f"{p['id']}-2"})
    return sorted(kept, key=lambda p: str(p["name"]))


def validate(data: Data) -> None:
    all_of = data["places"]
    if len(all_of) < 300 or not all(0 <= p["x"] <= WIDTH and 0 <= p["y"] <= HEIGHT for p in all_of):
        raise SourceError(f"{len(all_of)} places, or some outside the map")
