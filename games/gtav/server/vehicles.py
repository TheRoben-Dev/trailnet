"""Every vehicle of the game, from DurtyFree's data dumps: name, maker, kind and seats.

Their top speeds are far from what players measure, so those stay out."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

from .ground import RAW

SCHEMA = 1
URL = f"{RAW}/vehicles.json"
# The game's own classes, and what we call them. Trains, trailers and the police's own aren't something to own.
KINDS = {
    "SUPER": "Super", "SPORT": "Sports", "SPORT_CLASSIC": "Sports classics",
    "MUSCLE": "Muscle", "COUPE": "Coupes", "SEDAN": "Sedans", "COMPACT": "Compacts", "SUV": "SUVs",
    "OFF_ROAD": "Off-road", "MOTORCYCLE": "Motorcycles", "OPEN_WHEEL": "Open wheel", "VAN": "Vans", "CYCLE": "Bicycles", "BOAT": "Boats",
    "HELICOPTER": "Helicopters", "PLANE": "Planes", "MILITARY": "Military", "COMMERCIAL": "Commercial", "INDUSTRIAL": "Industrial",
    "SERVICE": "Service", "UTILITY": "Utility", "EMERGENCY": "Emergency",
}
Data = dict[str, Any]


def fetch(client: httpx.Client, previous: Data | None) -> Data:
    response = client.head(URL)
    response.raise_for_status()
    stamp = response.headers.get("etag", "").removeprefix("W/")
    if previous and stamp and previous.get("stamp") == stamp and previous.get("schema") == SCHEMA:
        return previous
    response = client.get(URL)
    response.raise_for_status()
    return {"schema": SCHEMA, "stamp": stamp, "vehicles": vehicles(response.json())}


def vehicles(raw: list[Data]) -> list[Data]:
    """One for each name. The game has several models of some, such as one with and one without a load."""
    out: dict[str, Data] = {}
    try:
        for v in raw:
            name, maker = (((v[k] or {}).get("English") or "").strip() for k in ("DisplayName", "ManufacturerDisplayName"))
            maker = "" if maker == "NULL" else maker
            kind = KINDS.get(v["Class"])
            if not kind or not name or name == "NULL" or v["Type"] in ("TRAIN", "TRAILER"):
                continue
            key = re.sub(r"[^a-z0-9]+", "-", f"{maker} {name}".lower()).strip("-")
            out.setdefault(key, {"id": key, "name": name, "maker": maker, "kind": kind, "seats": v["Seats"]})
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the vehicles have a new form: {error!r}") from error
    return sorted(out.values(), key=lambda v: (v["name"].lower(), v["id"]))


def validate(data: Data) -> None:
    if len(data["vehicles"]) < 600:
        raise SourceError(f"only {len(data['vehicles'])} vehicles")
