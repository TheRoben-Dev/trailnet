"""Where the data comes from, in the form the rest of the module uses.

Bungie publishes the game's own tables, its "manifest", for everyone and without a key. The table of items alone is 200 MB, so tables are read
one row at a time, and only when the game has a new version. Destiny Item Manager knows which season an item came with.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterator
from typing import Any

import httpx

from trailnet.games import SourceError

SCHEMA = 1
BUNGIE = "https://www.bungie.net"
SEASONS = "https://raw.githubusercontent.com/DestinyItemManager/d2-additional-info/master/output"
TITLES, CATALYSTS, BOOKS = 616318467, 2744330515, 4077680549  # The branches of the game's menus that are read here.
WEAPON, ARMOR, PLUG = 3, 2, 19
LEGENDARY, EXOTIC = 5, 6
SLOTS = {2: "kinetic", 3: "energy", 4: "power"}
CLASSES = {0: "titan", 1: "hunter", 2: "warlock"}
Data = dict[str, Any]
Table = dict[int, Data]


class Manifest:
    def __init__(self, client: httpx.Client):
        self.client = client
        response = client.get(f"{BUNGIE}/Platform/Destiny2/Manifest/")
        response.raise_for_status()
        try:
            about = response.json()["Response"]
            self.version = str(about["version"])
            self.paths: dict[str, str] = about["jsonWorldComponentContentPaths"]["en"]
        except (KeyError, TypeError, ValueError) as error:
            raise SourceError(f"the manifest has a new form: {error!r}") from error

    def known(self, previous: Data | None) -> bool:
        return previous is not None and previous.get("version") == self.version and previous.get("schema") == SCHEMA

    def rows(self, name: str) -> Iterator[Data]:
        path = self.paths.get(f"Destiny{name}Definition", "")
        if not path.startswith("/common/"):
            raise SourceError(f"there is no table {name}")
        with self.client.stream("GET", BUNGIE + path) as response:
            response.raise_for_status()
            yield from (row for row in rows(response.iter_text(1 << 20)) if not row.get("redacted"))

    def table(self, name: str) -> Table:
        return {row["hash"]: row for row in self.rows(name)}


def rows(chunks: Iterator[str]) -> Iterator[Data]:
    """The values of one large JSON object, without ever holding all of it."""
    decoder, start, text = json.JSONDecoder(), re.compile(r'\s*[{,]\s*"\d+"\s*:\s*'), ""
    for chunk in chunks:
        text += chunk
        at = 0
        while match := start.match(text, at):
            try:
                value, end = decoder.raw_decode(text, match.end())
            except ValueError:
                break  # The rest of this row is in the next chunk.
            yield value
            at = end
        text = text[at:]
    if text.strip() not in {"}", "{}"}:
        raise SourceError("a table is cut off, or has a new form")


def name(row: Data | None) -> str:
    return " ".join(str((row or {}).get("displayProperties", {}).get("name", "")).split())


def about(row: Data | None) -> str:
    return plain(str((row or {}).get("displayProperties", {}).get("description", "")))


def icon(row: Data) -> str | None:
    path = row.get("displayProperties", {}).get("icon") or ""
    return path if re.fullmatch(r"/[\w/.-]+\.(png|jpg)", path) else None


def plain(text: str) -> str:
    """The game draws a small picture for a word in brackets. Next to the same word, one of them is enough."""
    text = re.sub(r"\[([^\]#]+)\]\s*(?=\1)", "", text)
    text = re.sub(r"\[([^\]#]+)\]", r"\1", text)
    return re.sub(r"\n{3,}", "\n\n", text.replace("\r", "")).strip()


def children(nodes: Table, node: int, kind: str) -> list[int]:
    """What the game lists below one entry of a menu, in its order."""
    single = {"presentationNodes": "presentationNodeHash", "records": "recordHash"}[kind]
    return [int(c[single]) for c in nodes[node]["children"][kind]]


# --- Triumphs ---------------------------------------------------------------


def fetch_triumphs(client: httpx.Client, previous: Data | None) -> Data:
    manifest = Manifest(client)
    if previous and manifest.known(previous):
        return previous
    found = triumphs(manifest.table("PresentationNode"), manifest.table("Record"), manifest.table("Objective"))
    return {"schema": SCHEMA, "version": manifest.version, **found}


def triumphs(nodes: Table, records: Table, objectives: Table) -> Data:
    """The seals with what each asks for, and the catalysts."""
    try:
        seals = []
        for key in children(nodes, TITLES, "presentationNodes"):
            seal = nodes[key]
            titles = records[seal["completionRecordHash"]]["titleInfo"]["titlesByGender"]
            seals.append({
                "id": str(key), "name": name(seal), "title": " / ".join(dict.fromkeys(titles.values())), "about": about(seal),
                "icon": seal.get("originalIcon") or icon(seal), "record": str(seal["completionRecordHash"]),
                "items": [triumph(records[r], objectives) for r in children(nodes, key, "records") if r in records],
            })
        catalysts = [
            {**triumph(records[r], objectives), "how": plain(records[r]["stateInfo"]["obscuredDescription"])}
            for slot in children(nodes, CATALYSTS, "presentationNodes") for r in children(nodes, slot, "records") if r in records
        ]
        return {"seals": seals, "catalysts": catalysts}
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the Triumphs have a new form: {error!r}") from error


def triumph(record: Data, objectives: Table) -> Data:
    state, steps = record["stateInfo"], record.get("objectiveHashes") or []
    if not steps and (intervals := record["intervalInfo"]["intervalObjectives"]):
        steps = [intervals[-1]["intervalObjectiveHash"]]
    goals = [[plain(o["progressDescription"]), o["completionValue"]] for h in steps if (o := objectives.get(h))]
    return {
        "id": str(record["hash"]), "name": plain(name(record)), "about": about(record), "goals": goals,
        **({"secret": True} if state["obscuredName"] or state["obscuredDescription"] else {}), **({"gild": True} if record["forTitleGilding"] else {}),
    }


def validate_triumphs(data: Data) -> None:
    ids = [t["id"] for s in data["seals"] for t in s["items"]]
    if len(data["seals"]) < 25 or len(ids) < 300 or len(data["catalysts"]) < 80:
        raise SourceError(f"only {len(data['seals'])} seals with {len(ids)} Triumphs, and {len(data['catalysts'])} catalysts")


# --- weapons and exotics ----------------------------------------------------


def fetch_arsenal(client: httpx.Client, previous: Data | None) -> Data:
    manifest = Manifest(client)
    if previous and manifest.known(previous):
        return previous
    try:
        gear, plugs = [], {}
        for row in manifest.rows("InventoryItem"):
            if wanted(row):
                gear.append(row)
            elif row.get("itemType") == PLUG and row.get("plug", {}).get("plugCategoryIdentifier") in PERKS:
                plugs[row["hash"]] = row
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the items have a new form: {error!r}") from error
    found = arsenal(gear, plugs, manifest.table("Collectible"), manifest.table("PlugSet"), manifest.table("DamageType"))
    return {"schema": SCHEMA, "version": manifest.version, **found}


PERKS = {"frames": "trait", "origins": "origin", "intrinsics": "frame"}
HARDER = re.compile(r" \((?:Adept|Timelost|Harrowed)\)$")  # The same weapon from the hardest version of an activity.
EMPTY = re.compile(r"^(?:Empty|Default|Restore)\b")


def wanted(item: Data) -> bool:
    kind, tier = item.get("itemType"), item.get("inventory", {}).get("tierType")
    return bool(name(item)) and ((kind == WEAPON and tier in {LEGENDARY, EXOTIC}) or (kind == ARMOR and tier == EXOTIC and "collectibleHash" in item))


def arsenal(gear: list[Data], plugs: Table, collectibles: Table, plug_sets: Table, damage: Table) -> Data:
    try:
        # Weapons whose parts can be chosen are there twice, and either one counts as having it.
        exotics: dict[str, Data] = {}
        for i in sorted(gear, key=lambda i: i["index"]):
            if i["inventory"]["tierType"] == EXOTIC and (collectible := collectibles.get(i.get("collectibleHash", 0))):
                found = exotic(i, collectible, damage)
                exotics[found["name"]] = {**found, "got": [*exotics.get(found["name"], found | {"got": []})["got"], *found["got"]]}
        # A weapon that came back is in the list once for every time. The last of them is the one that still drops.
        latest: dict[str, Data] = {}
        legendary = [i for i in gear if i["inventory"]["tierType"] == LEGENDARY]
        for i in sorted(legendary, key=lambda i: (not HARDER.search(name(i)), "collectibleHash" in i, i["index"])):
            latest[HARDER.sub("", name(i))] = i
        # The oldest ones come with fixed perks, so there is nothing to look for on them.
        weapons = [w for w in (weapon(i, plugs, collectibles, plug_sets, damage) for i in latest.values()) if any(len(c) > 1 for c in w["perks"])]
        named = {name(p): p for p in sorted(plugs.values(), key=lambda p: -p["index"])}
        used = {n: {"about": about(named[n]), "icon": icon(named[n]), "kind": PERKS[named[n]["plug"]["plugCategoryIdentifier"]]}
                for n in sorted({n for w in weapons for c in w["perks"] for n in c})}
        elements = {name(d): icon(d) for d in damage.values() if d.get("showIcon", True)}
        return {"exotics": list(exotics.values()), "weapons": sorted(weapons, key=lambda w: w["name"]), "perks": used, "elements": elements}
    except (KeyError, TypeError, AttributeError, IndexError) as error:
        raise SourceError(f"the items have a new form: {error!r}") from error


def shared(item: Data, collectible: Data | None, damage: Table) -> Data:
    return {
        "id": str(item["hash"]), "name": name(item), "kind": item["itemTypeDisplayName"], "icon": icon(item), "mark": item.get("iconWatermark"),
        "element": name(damage.get(item.get("defaultDamageTypeHash", 0))) or None,
        "from": re.sub(r"^Source: ", "", (collectible or {}).get("sourceString", "")).strip(),
    }


def exotic(item: Data, collectible: Data, damage: Table) -> Data:
    group = CLASSES[item["classType"]] if item["itemType"] == ARMOR else slot(item)
    return {**shared(item, collectible, damage), "group": group, "got": [str(collectible["hash"])], "lore": item.get("loreHash")}


def slot(item: Data) -> str:
    return next((SLOTS[c] for c in item.get("itemCategoryHashes", []) if c in SLOTS), "kinetic")


def weapon(item: Data, plugs: Table, collectibles: Table, plug_sets: Table, damage: Table) -> Data:
    frame, columns = None, []
    for socket in item.get("sockets", {}).get("socketEntries", []):
        first = socket.get("singleInitialItemHash")
        pool = plug_sets.get(socket.get("randomizedPlugSetHash", 0), {}).get("reusablePlugItems") or [{"plugItemHash": first, "currentlyCanRoll": True}]
        listed = [plugs[p["plugItemHash"]] for p in pool if p["currentlyCanRoll"] and p["plugItemHash"] in plugs]
        kinds = {PERKS[p["plug"]["plugCategoryIdentifier"]] for p in listed}
        names = list(dict.fromkeys(name(p) for p in listed if name(p) and not EMPTY.match(name(p)) and not p["itemTypeDisplayName"].startswith("Enhanced")))
        if kinds == {"frame"} and frame is None:
            frame = names[0] if names else None
        elif kinds and "frame" not in kinds and names:
            columns.append(names)
    return {**shared(item, collectibles.get(item.get("collectibleHash", 0)), damage), "slot": slot(item), "frame": frame, "perks": columns}


def validate_arsenal(data: Data) -> None:
    if len(data["exotics"]) < 200 or len(data["weapons"]) < 700 or len(data["perks"]) < 150:
        raise SourceError(f"only {len(data['exotics'])} exotics, {len(data['weapons'])} weapons and {len(data['perks'])} perks")


# --- lore -------------------------------------------------------------------


def fetch_lore(client: httpx.Client, previous: Data | None) -> Data:
    manifest = Manifest(client)
    if previous and manifest.known(previous):
        return previous
    found = lore(manifest.table("PresentationNode"), manifest.table("Record"), manifest.table("Lore"))
    return {"schema": SCHEMA, "version": manifest.version, **found}


def lore(nodes: Table, records: Table, texts: Table) -> Data:
    """The books as the game has them, and every text by its number, because exotics name theirs."""
    try:
        books = []
        for shelf in children(nodes, BOOKS, "presentationNodes"):
            for book in children(nodes, shelf, "presentationNodes"):
                pages = [records[r].get("loreHash") for r in children(nodes, book, "records") if r in records]
                books.append({"id": str(book), "name": name(nodes[book]), "pages": [str(p) for p in pages if p in texts]})
        found = {str(k): [name(t), " ".join(t.get("subtitle", "").split()), t["displayProperties"].get("description", "")] for k, t in texts.items()}
        return {"books": books, "texts": {k: t for k, t in found.items() if t[2].strip()}}
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the lore has a new form: {error!r}") from error


def validate_lore(data: Data) -> None:
    if len(data["books"]) < 70 or len(data["texts"]) < 2500:
        raise SourceError(f"only {len(data['books'])} books and {len(data['texts'])} texts")


# --- seasons ----------------------------------------------------------------


def fetch_seasons(client: httpx.Client, previous: Data | None) -> Data:
    """Items carry no season, only the small picture of one in their corner."""
    found = {}
    for key, file in (("marks", "watermark-to-season"), ("items", "seasons")):
        response = client.get(f"{SEASONS}/{file}.json")
        response.raise_for_status()
        found[key] = response.json()
    return found


def validate_seasons(data: Data) -> None:
    if len(data["marks"]) < 40 or not all(isinstance(v, int) for v in [*data["marks"].values(), *data["items"].values()]):
        raise SourceError("the seasons have a new form")
