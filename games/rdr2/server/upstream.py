"""Files of RDOMap, jeanropke's map project on GitHub."""

from __future__ import annotations

from typing import Any

import httpx

SITE = "https://github.com/jeanropke/RDOMap"
RAW = "https://raw.githubusercontent.com/jeanropke/RDOMap/master"


def changed(client: httpx.Client, previous: dict[str, Any] | None, schema: int, files: dict[str, str]) -> tuple[dict[str, str], dict[str, Any]] | None:
    """Downloads the files, or nothing when all of them are as they were."""
    stamps = {}
    for name, path in files.items():
        response = client.head(f"{RAW}/{path}")
        response.raise_for_status()
        stamps[name] = response.headers.get("etag", "").removeprefix("W/")
    if previous and previous.get("stamps") == stamps and all(stamps.values()) and previous.get("schema") == schema:
        return None
    raw = {}
    for name, path in files.items():
        response = client.get(f"{RAW}/{path}")
        response.raise_for_status()
        raw[name] = response.json()
    return stamps, raw


def spot(point: dict[str, Any]) -> tuple[float, float]:
    """Units to the right and down. RDOMap has the latitude in `x`, negative, and the longitude in `y`."""
    down, right = (point["lat"], point["lng"]) if "lat" in point else (point["x"], point["y"])
    return round(float(right), 2), round(-float(down), 2)
