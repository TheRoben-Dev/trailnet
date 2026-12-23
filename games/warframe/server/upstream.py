"""Where the data comes from, in the form the rest of the module uses.

WFCD's two packages carry the game's own item list and lore texts, warframe-drop-data is Digital Extremes' public drop table as JSON, and
warframe-worldstate-data names the places. The game's own servers answer only for what is live, and for a player's profile (live.py, account.py).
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
NPM = "https://registry.npmjs.org"
RAW = "https://raw.githubusercontent.com/WFCD"
ITEMS, CODEX = "@wfcd/items", "warframe-public-export-plus"
DROPS = f"{RAW}/warframe-drop-data/main/data"
NODES = f"{RAW}/warframe-worldstate-data/master/data"
PICTURES = f"{RAW}/warframe-items/master/data/img"
Data = dict[str, Any]


def short(kind: str) -> str:
    """The game's internal names are long and say what a thing is. This stands for one everywhere, also in picture names."""
    return hashlib.sha256(kind.encode()).hexdigest()[:8]


def package(client: httpx.Client, name: str, wanted: set[str], previous: Data | None) -> tuple[str, dict[str, Any] | None]:
    """The newest version of an npm package and the JSON files we want from it, or none of them if we have that version."""
    response = client.get(f"{NPM}/{name}/latest")
    response.raise_for_status()
    about = response.json()
    version, dist = str(about["version"]), about["dist"]
    if previous and previous.get("version") == version and previous.get("schema") == SCHEMA:
        return version, None
    if not str(dist["tarball"]).startswith(f"{NPM}/"):
        raise SourceError("the package is somewhere else")
    archive = client.get(dist["tarball"])
    archive.raise_for_status()
    if f"sha512-{base64.b64encode(hashlib.sha512(archive.content).digest()).decode()}" not in str(dist["integrity"]).split():
        raise SourceError("the package is damaged")
    return version, unpack(archive.content, wanted)


def unpack(archive: bytes, wanted: set[str]) -> dict[str, Any]:
    found: dict[str, Any] = {}
    with tarfile.open(fileobj=io.BytesIO(archive), mode="r:gz") as tar:
        for member in tar:
            name = member.name.removeprefix("package/")
            if name in wanted and member.isfile() and (body := tar.extractfile(member)):
                found[name.rsplit("/", 1)[-1].removesuffix(".json")] = json.load(body)
    if len(found) < len(wanted):
        raise SourceError(f"the package has {len(found)} of {len(wanted)} files")
    return found


# --- items ------------------------------------------------------------------

GEAR = {
    "Warframes": "frame", "Primary": "primary", "Secondary": "secondary", "Melee": "melee", "Pets": "companion", "Sentinels": "companion",
    "SentinelWeapons": "robotic", "Arch-Gun": "vehicle", "Arch-Melee": "vehicle", "Archwing": "vehicle", "Misc": "vehicle",
}
MATERIALS = ("Components", "Resources", "Fish", "Gear")
ITEM_FILES = {f"data/json/{n}.json" for n in (*GEAR, *MATERIALS)}
WORTH = {"frame", "companion"}  # Two hundred mastery for a rank. Weapons give half of that.
COPIES = {"/Lotus/Weapons/Tenno/Grimoire/TnDoppelgangerGrimoire"}  # Marked in the list, but only an enemy carries it.
TAGS = {"Kuva Lich": "lich", "Tenet": "tenet", "Technocyte Coda": "coda", "Baro": "baro", "Prisma": "baro", "Invasion Reward": "invasion"}


def fetch_items(client: httpx.Client, previous: Data | None) -> Data:
    version, files = package(client, ITEMS, ITEM_FILES, previous)
    if files is None:
        assert previous
        return previous
    return {"schema": SCHEMA, "version": version, "items": items(files)}


def items(files: dict[str, list[Data]]) -> list[Data]:
    """Everything that gives mastery, in the order of the groups."""
    try:
        found = [(group, i) for name, group in GEAR.items() for i in files[name] if i.get("masterable") and i["uniqueName"] not in COPIES]
        ids = {i["uniqueName"]: i for _, i in found}
        names = {i["uniqueName"]: i["name"] for name in (*MATERIALS, *GEAR) for i in files[name] if i.get("name")}
        return [item(group, i, names, ids) for group, i in found if i.get("productCategory") != "SpecialItems"]
    except (KeyError, TypeError) as error:
        raise SourceError(f"the items have a new form: {error!r}") from error


def item(group: str, raw: Data, names: dict[str, str], known: dict[str, Data]) -> Data:
    kind = raw.get("type") or ""
    if kind == "Kitgun Component":
        group = "secondary"
    elif kind == "Necramech":
        group = "vehicle"
    elif raw.get("productCategory") == "OperatorAmps":
        group = "amp"
    big = group in WORTH or kind in {"Necramech", "Archwing", "K-Drive Component"}
    parts = [
        {"name": names[p["uniqueName"]], "count": p["itemCount"], **({"item": short(p["uniqueName"])} if p["uniqueName"] in known else {})}
        for p in raw.get("components") or [] if p["uniqueName"] in names
    ]
    tags = sorted({TAGS[t] for t in raw.get("tags") or [] if t in TAGS})
    return {
        "id": short(raw["uniqueName"]), "type": raw["uniqueName"], "name": raw["name"], "group": group, "kind": kind, "each": 200 if big else 100,
        "cap": raw.get("maxLevelCap") or (40 if kind == "Necramech" else 30), "rank": raw.get("masteryReq") or 0,
        "prime": raw.get("isPrime") is True, "vaulted": raw.get("vaulted") is True,
        "credits": raw.get("bpCost") or None, "tags": tags, "since": raw.get("releaseDate"), "wiki": raw.get("wikiaUrl"), "image": raw.get("imageName"),
        "parts": parts,
    }


def validate_items(data: Data) -> None:
    ids = [i["id"] for i in data["items"]]
    if len(ids) < 700 or len(ids) != len(set(ids)):
        raise SourceError(f"{len(ids)} items that give mastery, or two with the same id")


# --- drops ------------------------------------------------------------------

REFINED = re.compile(r" Relic \((?!Intact)")


def fetch_drops(client: httpx.Client, previous: Data | None) -> Data:
    response = client.get(f"{DROPS}/info.json")
    response.raise_for_status()
    info = response.json()
    if previous and previous.get("version") == info["hash"] and previous.get("schema") == SCHEMA:
        return previous
    response = client.get(f"{DROPS}/all.slim.json")
    response.raise_for_status()
    return drops(response.json(), info)


def drops(rows: list[Data], info: Data) -> Data:
    """Places once each, and for every item where it drops. A relic is there as it drops; refining it only shifts the chances by fixed steps."""
    places: dict[str, int] = {}
    found: dict[str, list[list[Any]]] = {}
    try:
        for row in rows:
            # A few enemies are listed without a chance, as null or as the text "NaN".
            chance = float(row["chance"] or 0)
            if REFINED.search(row["place"]) or not chance > 0:
                continue
            place = places.setdefault(re.sub(r"</?b>", "", row["place"]).strip(), len(places))
            line = [place, chance, *([str(row["stage"])] if row.get("stage") else [])]
            if line not in (seen := found.setdefault(row["item"].strip(), [])):
                seen.append(line)
        return {"schema": SCHEMA, "version": info["hash"], "modified": info["modified"], "places": list(places), "items": found}
    except (KeyError, TypeError, ValueError, AttributeError) as error:
        raise SourceError(f"the drop table has a new form: {error!r}") from error


def validate_drops(data: Data) -> None:
    if len(data["items"]) < 3000 or len(data["places"]) < 1500:
        raise SourceError(f"only {len(data['items'])} items in {len(data['places'])} places")


# --- the star chart ---------------------------------------------------------

NODE_FILES = ("solNodes", "missionTypes", "sortieData")


def fetch_nodes(client: httpx.Client, previous: Data | None) -> Data:
    files = {}
    for name in NODE_FILES:
        response = client.get(f"{NODES}/{name}.json")
        response.raise_for_status()
        files[name] = response.json()
    return nodes(files)


def nodes(files: Data) -> Data:
    """Names for what the game's live data gives only as codes."""
    try:
        return {
            "schema": SCHEMA,
            "nodes": {tag: place(n["value"]) for tag, n in files["solNodes"].items() if n["value"] != tag},
            "missions": {k: v["value"] for k, v in files["missionTypes"].items()},
            "modifiers": {k: [v, files["sortieData"]["modifierDescriptions"].get(k, "")] for k, v in files["sortieData"]["modifierTypes"].items()},
            "bosses": {k: [v["name"], v["faction"]] for k, v in files["sortieData"]["bosses"].items()},
        }
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the names have a new form: {error!r}") from error


def place(text: str) -> list[str]:
    match = re.fullmatch(r"(.+?)\s*\(([^()]+)\)", text)
    return [match[1], match[2]] if match else [text, ""]


def validate_nodes(data: Data) -> None:
    if len(data["nodes"]) < 300 or len(data["missions"]) < 20:
        raise SourceError(f"only {len(data['nodes'])} places")


# --- the codex --------------------------------------------------------------

CODEX_FILES = {f"{n}.json" for n in ("ExportRegions", "ExportCodex", "ExportWarframes", "ExportDojoRecipes", "ExportRecipes", "ExportVendors", "dict.en")}
JUNCTION = 7


def fetch_codex(client: httpx.Client, previous: Data | None) -> Data:
    version, files = package(client, CODEX, CODEX_FILES, previous)
    if files is None:
        assert previous
        return previous
    return {"schema": SCHEMA, "version": version, **codex(files)}


def codex(files: Data) -> Data:
    words: dict[str, str] = files["dict.en"]

    def say(key: str | None) -> str:
        return words.get(key or "", "")

    def made(blueprint: str) -> str:
        return str(files["ExportRecipes"].get(blueprint, {}).get("resultType", blueprint))

    try:
        regions = {
            tag: {"name": tidy(say(r["name"])), "system": say(r["systemName"]), "exp": 1000 if r["nodeType"] == JUNCTION else r["masteryExp"],
                  "quests": [q.rsplit("/", 1)[-1] for q in r.get("questReqs") or []]}
            for tag, r in files["ExportRegions"].items() if say(r["name"])
        }
        lore = [
            {"key": key.rsplit("/", 1)[-1], "from": key.rsplit("/", 2)[-2], "name": tidy(say(f["name"])), "text": say(f.get("description")),
             "secret": say((f.get("secretTransmission") or {}).get("text"))}
            for key, f in files["ExportCodex"]["loreFragments"].items()
        ]
        vendors: dict[str, list[str]] = {}
        for manifest, v in files["ExportVendors"].items():
            for i in v["items"]:
                vendors.setdefault(short(made(i["storeItem"].replace("/StoreItems", ""))), []).append(manifest.rsplit("/", 1)[-1])
        return {
            "regions": regions, "lore": [f for f in lore if f["text"] or f["secret"]], "vendors": vendors,
            "dojo": sorted({short(made(b)) for b in files["ExportDojoRecipes"]["research"]}),
            "frames": {short(k): text for k, f in files["ExportWarframes"].items() if (text := say(f.get("longDescription")))},
        }
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the codex has a new form: {error!r}") from error


def tidy(name: str) -> str:
    """The game writes some names in capitals only."""
    return name.title() if name.isupper() and len(name) > 4 else name


def validate_codex(data: Data) -> None:
    if len(data["regions"]) < 250 or len(data["lore"]) < 100:
        raise SourceError(f"only {len(data['regions'])} places and {len(data['lore'])} texts")
