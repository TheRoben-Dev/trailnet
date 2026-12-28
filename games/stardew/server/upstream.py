"""stardew-valley-data on npm: the game's items, people, bundles, notes and books as JSON, with the pictures in the same project on GitHub."""

from __future__ import annotations

import base64
import hashlib
import io
import json
import tarfile
from typing import Any

import httpx

from trailnet.games import SourceError

SCHEMA = 1
PACKAGE = "stardew-valley-data"
NPM = "https://registry.npmjs.org"
PICTURES = "https://raw.githubusercontent.com/chiefpansancolt/stardew-valley-data"
FILES = (
    "animals", "artifacts", "artisan-goods", "bundles", "carpenter-shop", "collections", "cooking", "crafting", "crops", "fish", "forageables",
    "island-trader-shop", "krobus-shop", "lost-books", "minerals", "monster-loot", "monster-slayer-goals", "pierre-shop", "qi-shop", "seasons",
    "secret-notes", "special-orders", "trees", "universal-gifts", "villagers",
)
Data = dict[str, Any]


def fetch(client: httpx.Client, previous: Data | None) -> Data:
    response = client.get(f"{NPM}/{PACKAGE}/latest")
    response.raise_for_status()
    about = response.json()
    version, dist = str(about["version"]), about["dist"]
    if previous and previous.get("version") == version and previous.get("schema") == SCHEMA:
        return previous
    if not str(dist["tarball"]).startswith(f"{NPM}/"):
        raise SourceError("the package is somewhere else")
    archive = client.get(dist["tarball"])
    archive.raise_for_status()
    if f"sha512-{base64.b64encode(hashlib.sha512(archive.content).digest()).decode()}" not in str(dist["integrity"]).split():
        raise SourceError("the package is damaged")
    return {"schema": SCHEMA, "version": version, "files": unpack(archive.content)}


def unpack(archive: bytes) -> Data:
    wanted = {f"package/data/{name}.json": name for name in FILES}
    found: Data = {}
    with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
        for member in tar:
            if member.name in wanted and member.isfile() and (body := tar.extractfile(member)):
                found[wanted[member.name]] = json.load(body)
    if len(found) < len(wanted):
        raise SourceError(f"the package has {len(found)} of {len(wanted)} files")
    return found


# How many of each there are in 1.6. An update may add some, and never takes any away.
LEAST = {"fish": 72, "itemsShipped": 150, "artifacts": 42, "minerals": 53, "cooking": 80, "crafting": 145}


def validate(data: Data) -> None:
    files = data["files"]
    try:
        short = {k: len(files["collections"][k]) for k, n in LEAST.items() if len(files["collections"][k]) < n}
    except (KeyError, TypeError) as error:
        raise SourceError(f"the collections have a new form: {error!r}") from error
    if short or len(files["villagers"]) < 34 or len(files["lost-books"]) < 21:
        raise SourceError(f"too little in the package: {short or 'people or books are missing'}")
