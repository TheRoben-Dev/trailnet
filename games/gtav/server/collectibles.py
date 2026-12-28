"""Where things lie: story mode from two save tools with open licences, GTA Online from the list of a collector's mod."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

from .ground import inside, spot

RAW = "https://raw.githubusercontent.com"
ARCHIPELAGO = "https://github.com/dudleydehenau/GTAV-Archipelago"
EDITOR = "https://github.com/nikankad/GtaVEditor"
MOD = "https://github.com/sruckstar/CollectiblesV"
STORY = {
    "places": f"{RAW}/dudleydehenau/GTAV-Archipelago/HEAD/GameCollectibles/src/Core/Locations.cs",
    "feats": f"{RAW}/dudleydehenau/GTAV-Archipelago/HEAD/GameCollectibles/src/Core/FeatData.cs",
    "flights": f"{RAW}/nikankad/GtaVEditor/HEAD/src/SaveEditor.GtaV/Data/CollectibleLocations.txt",
}
ONLINE = {"list": f"{RAW}/sruckstar/CollectiblesV/HEAD/CollectiblesV/CollectList.cs"}

# Our layers, what the source calls them, and how many there are.
PLACES = {"spaceship": ("SpaceshipParts", 50), "scraps": ("LetterScraps", 50), "waste": ("NuclearWastes", 30), "submarine": ("SubmarineParts", 30),
          "mosaics": ("MonkeyMosaics", 50), "peyote": ("PeyotePlants", 27), "tracts": ("EpsilonTracts", 10)}
FLIGHTS = {"bridges": ("UnderTheBridge", 50), "knives": ("KnifeFlights", 15)}
SETS = {"figures": ("Figures", 100), "organics": ("LD", 100), "cards": ("PlayingCards", 54), "jammers": ("Jammer", 50), "props": ("MovieProps", 10)}
SIZES = {**{k: n for k, (_, n) in {**PLACES, **FLIGHTS}.items()}, "jumps": 50}

Data = dict[str, Any]
NUMBER = r"(-?\d+(?:\.\d+)?)f?"
VECTOR = re.compile(rf"new Vector3\(\s*{NUMBER}\s*,\s*{NUMBER}\s*,\s*{NUMBER}\s*\)")


def download(client: httpx.Client, urls: dict[str, str], previous: Data | None) -> tuple[dict[str, str], dict[str, str]]:
    """The files and their stamps. No files when none of them changed."""
    stamps = {}
    for name, url in urls.items():
        response = client.head(url)
        response.raise_for_status()
        stamps[name] = response.headers.get("etag", "").removeprefix("W/")
    if previous and previous.get("stamps") == stamps and all(stamps.values()):
        return {}, stamps
    files = {}
    for name, url in urls.items():
        response = client.get(url)
        response.raise_for_status()
        files[name] = response.text
    return files, stamps


def fetch_story(client: httpx.Client, previous: Data | None) -> Data:
    files, stamps = download(client, STORY, previous)
    return {"layers": story(files), "stamps": stamps} if files or not previous else previous


def fetch_online(client: httpx.Client, previous: Data | None) -> Data:
    files, stamps = download(client, ONLINE, previous)
    return {"layers": online(files["list"]), "stamps": stamps} if files or not previous else previous


def point(number: int, x: str, y: str) -> Data:
    right, down = spot(float(x), float(y))
    return {"id": str(number), "x": right, "y": down}


def table(code: str, name: str) -> list[Data]:
    """An array of places in the code, numbered from 1."""
    body = re.search(rf"\b{name}\s*=\s*\{{(.*?)\n\s*\}};", code, re.DOTALL)
    if not body:
        raise SourceError(f"the list {name} is gone")
    return [point(n, x, y) for n, (x, y, _) in enumerate(VECTOR.findall(body[1]), 1)]


def story(files: dict[str, str]) -> dict[str, list[Data]]:
    out = {ours: table(files["places"], name) for ours, (name, _) in PLACES.items()}
    out["jumps"] = table(files["feats"], "StuntJumps")
    # The game keeps bridges and knife flights in one list with gaps, so its own numbers are the ids.
    lines = [line.split(",") for line in files["flights"].splitlines() if line and not line.startswith("#")]
    for ours, (name, _) in FLIGHTS.items():
        try:
            out[ours] = [point(int(index), x, y) for kind, index, x, y, _ in lines if kind == name]
        except ValueError as error:
            raise SourceError(f"the list of flights has a new form: {error!r}") from error
    return out


def online(code: str) -> dict[str, list[Data]]:
    out = {}
    for ours, (name, _) in SETS.items():
        body = re.search(rf"Vector3 Get{name}Position\(int \w+\)(.*?)(?=\n\s*public static|\Z)", code, re.DOTALL)
        if not body:
            raise SourceError(f"the list {name} is gone")
        found = re.findall(rf"case (\d+):\s*return {VECTOR.pattern}", body[1])
        out[ours] = [point(int(n) + 1, x, y) for n, x, y, _ in found]
    return out


def check(layers: dict[str, list[Data]], sizes: dict[str, int]) -> None:
    for name, size in sizes.items():
        points = layers.get(name, [])
        if len(points) != size:
            raise SourceError(f"{name}: {len(points)} places instead of {size}")
        if len({p["id"] for p in points}) != size or not all(inside((p["x"], p["y"])) for p in points):
            raise SourceError(f"{name}: a place is there twice, or off the map")


def validate_story(data: Data) -> None:
    check(data["layers"], SIZES)


def validate_online(data: Data) -> None:
    check(data["layers"], {k: n for k, (_, n) in SETS.items()})
