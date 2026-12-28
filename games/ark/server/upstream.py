"""The numbers of ARK Smart Breeding, in the form the rest of the module uses.

It reads them out of the game's own files. A creature is in one or two lists: the one for Survival Evolved has the names and most numbers, and the one for
Survival Ascended has what's new or different. Only what is in the second one exists in this game.
"""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

SCHEMA = 1
VALUES = "cadon/ARKStatsExtractor"
PICTURES = "arkutils/species-images"
RAW = f"https://raw.githubusercontent.com/{VALUES}/dev/ARKBreedingStats/json"
IMAGES = f"https://raw.githubusercontent.com/{PICTURES}/main/images"
Data = dict[str, Any]

# Where a creature is from. Anything else is a copy for a mission, a boss fight or an event, and not something to look for in the wild.
FROM = {
    "ScorchedEarth": "Scorched Earth", "Aberration": "Aberration", "Extinction": "Extinction", "Ragnarok": "Ragnarok", "Valguero": "Valguero",
    "Genesis": "Genesis", "LostColony": "Lost Colony", "Astraeos": "Astraeos",
}
KINDS = {*FROM, "LostIsland", "Fjordur", "Companion", "Steampunk", "Wasteland", "Frontier", "Aberrant", "TheCenter", "Male", "Female", "Large", "Small",
         "Tamed", "Bog", "Snow", "Ocean", "Volcano", "Lunar"}
# Event creatures and wild ones that nobody can tame, but that have an egg in the game's files.
NOT = re.compile(r"^(Zombie|Bunny|Party|Dodo Wyvern|Diseased|Surface Reaper|Subterranean|Nameless|Scorpion$|Yeti|Rhyniognatha Drone|Polar )")
# The same animal with another skin, which eats the same.
SKIN = re.compile(r"^(Aberrant|X-|R-|Tek) ?")
OLD_FOOD = re.compile(r"Augmented|^Kibble$")


def get(client: httpx.Client, name: str) -> Any:
    response = client.get(f"{RAW}/{name}")
    response.raise_for_status()
    return response.json()


def fetch_creatures(client: httpx.Client, previous: Data | None) -> Data:
    files = {"ascended": get(client, "values/ASA-values.json")}
    version = str(files["ascended"].get("version"))
    if previous and previous.get("version") == version and previous.get("schema") == SCHEMA:
        return previous
    files |= {"evolved": get(client, "values/values.json"), "food": get(client, "tamingFoodData.json")}
    return {"schema": SCHEMA, "version": version, "creatures": creatures(files)}


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def creatures(files: Data) -> list[Data]:
    try:
        known = {s["blueprintPath"]: s for s in files["evolved"]["species"]}
        food = files["food"]["tamingFoodData"]
        found: dict[str, list[Data]] = {}
        classes: dict[str, set[str]] = {}
        for new in files["ascended"]["species"]:
            s = {**known.get(new["blueprintPath"], {}), **new}
            name = s.get("name")
            if not name or NOT.match(name):
                continue
            # Every copy of it counts when somebody brings in a creature, because a tamed one keeps the name of its copy.
            classes.setdefault(name, set()).add(s["blueprintPath"].rsplit(".", 1)[-1])
            if "/Genesis2/" not in s["blueprintPath"] and set(s.get("variants") or []) <= KINDS and s.get("fullStatsRaw") and (how(s) or s.get("breeding")):
                found.setdefault(name, []).append(s)
        # The one that can be tamed speaks for all with its name.
        return [creature(name, max(copies, key=lambda s: (how(s) != "", bool(s.get("breeding")))), sorted(classes[name]), food)
                for name, copies in sorted(found.items(), key=lambda x: x[0].lower())]
    except (KeyError, TypeError, AttributeError, IndexError) as error:
        raise SourceError(f"the creatures have a new form: {error!r}") from error


def how(s: Data) -> str:
    taming = s.get("taming") or {}
    return "knock" if taming.get("violent") else "hand" if taming.get("nonViolent") else ""


def creature(name: str, s: Data, classes: list[str], food: Data) -> Data:
    stats, taming, breeding = s["fullStatsRaw"], s.get("taming") or {}, s.get("breeding")
    way = how(s)
    wake = float(taming.get("wakeAffinityMult", 1)) if way == "hand" else 1.0
    out: Data = {
        "id": slug(name), "name": name, "classes": classes, "from": next((FROM[v] for v in s.get("variants") or [] if v in FROM), ""),
        "flies": s.get("isFlyer") is True, "how": way,
        # Health, stamina, oxygen, food, weight and melee damage: at level 1, and what a wild level adds, as a share of it.
        "stats": [[stats[i][0], stats[i][1]] if i < len(stats) and stats[i] else None for i in (0, 1, 3, 4, 7, 8)],
    }
    # Some are won over by a task of their own instead of by food, and then there's nothing to count.
    if way and wake > 0:
        eats = meals(name, food, wake, float(taming.get("wakeFoodDeplMult", 1)) if way == "hand" else 1.0)
        out["tame"] = {
            "need": [taming["affinityNeeded0"], taming["affinityIncreasePL"]], "loss": taming.get("tamingIneffectiveness", 0),
            "hunger": taming["foodConsumptionBase"] * taming["foodConsumptionMult"], "eats": eats,
            **({"torpor": [stats[2][0], stats[2][1], taming.get("torporDepletionPS0", 0)]} if way == "knock" and stats[2] else {}),
        }
    if breeding and breeding.get("maturationTime"):
        egg, belly = breeding.get("incubationTime") or 0, breeding.get("gestationTime") or 0
        out["raise"] = {
            "egg": egg, "belly": belly, "grow": breeding["maturationTime"], "rest": [breeding["matingCooldownMin"], breeding["matingCooldownMax"]],
            **({"warm": [breeding["eggTempMin"], breeding["eggTempMax"]]} if egg and breeding.get("eggTempMax") else {}),
        }
    return out


def meals(name: str, food: Data, wake: float, drain: float) -> list[list[Any]]:
    """What it eats while being tamed: the name, what it does for the bond, and how much hunger it stills. Empty when nobody has written it down yet."""
    own = food.get(name) or food.get(SKIN.sub("", name)) or {}
    special, usual = own.get("specialFoodValues") or {}, food["default"]["specialFoodValues"]
    out = []
    for one in own.get("eats") or []:
        value = special.get(one) or usual.get(one)
        if value and not OLD_FOOD.search(one) and value["a"] > 0 and value["f"] > 0:
            out.append([one.replace(" (ASA)", ""), round(value["a"] * value.get("q", 1) * wake, 4), round(value["f"] * drain, 4)])
    return out


def validate_creatures(data: Data) -> None:
    all_of = data["creatures"]
    fed, grown = sum(bool(c.get("tame", {}).get("eats")) for c in all_of), sum("raise" in c for c in all_of)
    if len(all_of) < 220 or fed < 150 or grown < 180:
        raise SourceError(f"only {len(all_of)} creatures, {fed} with food and {grown} that breed")
    if len({c["id"] for c in all_of}) < len(all_of):
        raise SourceError("two creatures share an address")


# --- pictures ---------------------------------------------------------------

def fetch_pictures(client: httpx.Client, _: Data | None) -> Data:
    response = client.get(f"{IMAGES}/_manifest.json")
    response.raise_for_status()
    return pictures(response.json())


def pictures(raw: Data) -> Data:
    """Each creature is drawn in grey, next to a mask that says which part has which of its six colours. The hash tells when a picture was replaced."""
    try:
        return {"files": {name: re.sub(r"\W", "", file["hash"].split(":")[1])[:8] for name, file in raw["files"].items() if name.endswith(".png")}}
    except (KeyError, TypeError, AttributeError, IndexError) as error:
        raise SourceError(f"the pictures have a new form: {error!r}") from error


def picture(name: str, files: dict[str, str]) -> list[str]:
    """The picture for this game, or the one from Survival Evolved where nobody has made a new one, and its mask."""
    for one in (f"{name}_ASA", f"{name}_ASA_1", f"{name}_ASA_v1", name):
        if f"{one}.png" in files:
            return [f"{one}.png", *([f"{one}_m.png"] if f"{one}_m.png" in files else [])]
    return []


def validate_pictures(data: Data) -> None:
    if len(data["files"]) < 500:
        raise SourceError(f"only {len(data['files'])} pictures")
