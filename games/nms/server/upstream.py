"""Where the data comes from, in the form the rest of the module uses.

nms-items-interface reads refining, cooking and prices out of the game's own files after each update, and has the glyphs as outlines. It has no crafting,
so that comes from the package behind the Assistant app, together with pictures and the texts of monoliths and logs. MBINCompiler publishes the names
that a save file hides behind three characters.
"""

from __future__ import annotations

import base64
import hashlib
import io
import json
import re
import tarfile
from typing import Any

import httpx

from trailnet.games import SourceError

SCHEMA = 1
TABLES, COMPILER, ASSISTANT = "rdlu/nms-items-interface", "monkeyman192/MBINCompiler", "assistantapps-nomanssky-info"
RAW = f"https://raw.githubusercontent.com/{TABLES}/main/data"
NPM = "https://registry.npmjs.org"
MAPPING = f"https://github.com/{COMPILER}/releases/latest/download/mapping.json"
PICTURES = "https://raw.githubusercontent.com/AssistantNMS/App/main/assets/images"
Data = dict[str, Any]


def get(client: httpx.Client, url: str) -> Any:
    response = client.get(url)
    response.raise_for_status()
    return response.json()


def clean(name: str) -> str:
    """Some names carry the game's markup, such as a picture."""
    return re.sub(r"\s+", " ", re.sub(r"<[^>]*>", "", name)).strip()


# --- refining and cooking ---------------------------------------------------

def fetch_recipes(client: httpx.Client, previous: Data | None) -> Data:
    about = get(client, f"{RAW}/source.json")
    try:
        version, build = str(about["game"]["version"]), f"{about['game']['build']}/{about['extracted']}"
    except (KeyError, TypeError) as error:
        raise SourceError(f"the recipes have a new form: {error!r}") from error
    if previous and previous.get("build") == build and previous.get("schema") == SCHEMA:
        return previous
    files = {name: get(client, f"{RAW}/{name}.json") for name in ("items", "recipes", "glyphs")}
    return {"schema": SCHEMA, "version": version, "build": build, **recipes(files)}


def recipes(files: Data) -> Data:
    try:
        items = {
            code: {"name": clean(i["name"]), "kind": clean(i["subtitle"]), "type": i["type"], "value": i["value"], "text": i["description"]}
            for code, i in files["items"].items() if clean(i["name"])
        }
        made = [
            {"how": r["domain"], "out": r["output"]["id"], "n": r["output"]["n"], "from": [[i["id"], i["n"]] for i in r["inputs"]], "time": r["time"],
             "name": r["operation"]}
            for r in files["recipes"] if all(i["id"] in items for i in [r["output"], *r["inputs"]])
        ]
        glyphs = [{"hex": g["hex"], "box": g["viewbox"], "transform": g["transform"], "paths": g["paths"]} for g in files["glyphs"]["glyphs"]]
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the recipes have a new form: {error!r}") from error
    return {"items": items, "recipes": made, "glyphs": glyphs}


def validate_recipes(data: Data) -> None:
    count = {how: sum(r["how"] == how for r in data["recipes"]) for how in ("refine", "cook")}
    if len(data["items"]) < 1200 or count["refine"] < 300 or count["cook"] < 1000:
        raise SourceError(f"only {len(data['items'])} items and {count} recipes")
    if [g["hex"] for g in data["glyphs"]] != list("0123456789ABCDEF"):
        raise SourceError("the glyphs aren't the sixteen we know")


# --- crafting, pictures and texts -------------------------------------------

# Each list of the app, and the group TrailNet puts its things in.
LISTS = {
    "RawMaterials": "material", "Products": "product", "TradeItems": "product", "Curiosity": "curiosity", "Others": "curiosity", "Cooking": "food",
    "Technology": "technology", "ConstructedTechnology": "building", "Buildings": "building",
}
WRECKED = re.compile(r"damage|broken|salvag|repair", re.IGNORECASE)  # What a crashed ship asks for isn't something to make.
FOLDER = "package/lib/assets/json/en"


def fetch_assistant(client: httpx.Client, previous: Data | None) -> Data:
    about = get(client, f"{NPM}/{ASSISTANT}/latest")
    version, dist = str(about["version"]), about["dist"]
    if previous and previous.get("version") == version and previous.get("schema") == SCHEMA:
        return previous
    if not str(dist["tarball"]).startswith(f"{NPM}/"):
        raise SourceError("the package is somewhere else")
    archive = client.get(dist["tarball"])
    archive.raise_for_status()
    if f"sha512-{base64.b64encode(hashlib.sha512(archive.content).digest()).decode()}" not in str(dist["integrity"]).split():
        raise SourceError("the package is damaged")
    return {"schema": SCHEMA, "version": version, **assistant(unpack(archive.content))}


def unpack(archive: bytes) -> dict[str, Any]:
    wanted = {f"{FOLDER}/{name}.lang.json": name for name in (*LISTS, "AlienPuzzle")}
    found: dict[str, Any] = {}
    with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
        for member in tar:
            if member.name in wanted and member.isfile() and (body := tar.extractfile(member)):
                found[wanted[member.name]] = json.load(body)
    if len(found) < len(wanted):
        raise SourceError(f"the package has {len(found)} of {len(wanted)} files")
    return found


def assistant(files: Data) -> Data:
    try:
        things = [
            {"id": i["Id"], "name": clean(i["Name"]), "group": group, "kind": clean(i.get("Group") or ""), "value": i.get("BaseValueUnits") or 0,
             "picture": i.get("Icon") or "", "colour": i.get("Colour") or "", "from": [[p["Id"], p["Quantity"]] for p in i.get("RequiredItems") or []],
             "symbol": i.get("Abbrev") or "", "text": i.get("Description") or ""}
            for name, group in LISTS.items() for i in files[name] if clean(i["Name"]) and not (group == "technology" and WRECKED.search(i.get("Group") or ""))
        ]
        texts = {t["Id"]: [*t["IncomingMessages"]] for t in files["AlienPuzzle"]}
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the app's data has a new form: {error!r}") from error
    return {"things": things, "texts": texts}


def validate_assistant(data: Data) -> None:
    crafted = sum(bool(t["from"]) for t in data["things"])
    if crafted < 1000 or len(data["texts"]) < 400:
        raise SourceError(f"only {crafted} things to craft and {len(data['texts'])} texts")


# --- save files -------------------------------------------------------------

# Everything web/save.ts looks at. The rest of a save's few thousand names stays where it is.
FIELDS = """ActiveContext BaseContext PlayerStateData CommonStateData SaveName TotalPlayTime
Slots Type InventoryType Id Amount Inventory Inventory_Cargo FreighterInventory FreighterInventory_Cargo ShipOwnership VehicleOwnership FoodUnitInventory
ChestMagicInventory ChestMagic2Inventory CookingIngredientsInventory FishPlatformInventory RocketLockerInventory CorvetteStorageInventory
KnownProducts KnownTech KnownPortalRunes Units Nanites Specials
PersistentPlayerBases BaseType PersistentBaseTypes GalacticAddress Name Objects Position LastUpdateTimestamp""".split()
FIELDS += [f"Chest{n}Inventory" for n in range(1, 11)]


def fetch_saves(client: httpx.Client, _: Data | None) -> Data:
    return saves(get(client, MAPPING))


def saves(raw: Data) -> Data:
    try:
        names = {m["Value"]: m["Key"] for m in raw["Mapping"]}
        return {"schema": SCHEMA, "version": raw["libMBIN_version"], "fields": {f: names[f] for f in FIELDS if f in names}}
    except (KeyError, TypeError) as error:
        raise SourceError(f"the names in saves have a new form: {error!r}") from error


def validate_saves(data: Data) -> None:
    if missing := {"PlayerStateData", "Slots", "Id", "Amount", "PersistentPlayerBases", "GalacticAddress"} - set(data["fields"]):
        raise SourceError(f"a save's names lack {sorted(missing)}")
