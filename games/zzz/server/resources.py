"""EnkaNetwork's store for ZZZ: agents, W-Engines, drive discs, their numbers and images."""

from __future__ import annotations

from typing import Any

import httpx

from trailnet.games import SourceError

RAW = "https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/zzz"
IMAGES = "https://enka.network"
FILES = ("avatars", "weapons", "equipments", "locs", "property")
SCHEMA = 1
# The base element of the special ones, which count as it in every way that matters here.
ELEMENTS = {
    "Physics": "Physical", "Fire": "Fire", "Ice": "Ice", "Elec": "Electric", "Ether": "Ether", "Wind": "Wind", "Lumen": "Lumiflux",
}
SPECIAL = {"FireFrost": "Frost", "AuricEther": "Auric Ink", "ZhenZhenAssault": "Honed Edge", "GenesisFlare": "Genesis Flare"}
# The names the game shows for a stat. Ids that end in 2 are percentages of a base stat.
PROPERTIES: dict[str, tuple[str, bool]] = {
    "11102": ("HP", True), "11103": ("HP", False), "12102": ("ATK", True), "12103": ("ATK", False), "13102": ("DEF", True), "13103": ("DEF", False),
    "12202": ("Impact", True), "20103": ("CRIT Rate", True), "21103": ("CRIT DMG", True), "23103": ("PEN Ratio", True), "23203": ("PEN", False),
    "30502": ("Energy Regen", True), "31203": ("Anomaly Proficiency", False), "31402": ("Anomaly Mastery", True),
    "31503": ("Physical DMG Bonus", True), "31603": ("Fire DMG Bonus", True), "31703": ("Ice DMG Bonus", True), "31803": ("Electric DMG Bonus", True),
    "31903": ("Ether DMG Bonus", True), "32303": ("Wind DMG Bonus", True),
}


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    stamps = {}
    for name in FILES:
        response = client.head(f"{RAW}/{name}.json")
        response.raise_for_status()
        stamps[name] = response.headers.get("etag", "").removeprefix("W/")
    if previous and previous.get("stamps") == stamps and all(stamps.values()) and previous.get("schema") == SCHEMA:
        return previous
    raw = {}
    for name in FILES:
        response = client.get(f"{RAW}/{name}.json")
        response.raise_for_status()
        raw[name] = response.json()
    return {**normalize(raw), "stamps": stamps, "schema": SCHEMA}


def normalize(raw: dict[str, Any]) -> dict[str, Any]:
    try:
        text = raw["locs"]["en"]
        agents = {}
        for aid, a in raw["avatars"].items():
            kinds = a["ElementTypes"]
            element = next((ELEMENTS[k] for k in kinds if k in ELEMENTS), None)
            if element is None:
                raise ValueError(f"agent {aid} has no known attribute: {kinds}")
            special = next((SPECIAL.get(k) for k in kinds if k not in ELEMENTS), None)
            agents[aid] = {
                "name": text.get(a["Name"], a["Name"]), "path": a["ProfessionType"], "element": element, "rarity": a["Rarity"] + 1,
                **({"special": special} if special else {}),
                "stats": {
                    "base": a["BaseProps"], "growth": a["GrowthProps"], "promotion": a["PromotionProps"], "core": a["CoreEnhancementProps"],
                },
                "cone": str(a["WeaponId"]) if str(a["WeaponId"]) in raw["weapons"] else None,
                "images": {"icon": picture(a["CircleIcon"]), "preview": picture(a["Image"])},
            }
        engines = {
            wid: {
                "name": text[w["ItemName"]], "path": w["ProfessionType"], "rarity": w["Rarity"] + 1,
                "main": stat(w["MainStat"]), "second": stat(w["SecondaryStat"]), "image": picture(w["ImagePath"]),
            }
            for wid, w in raw["weapons"].items() if w["ItemName"] in text
        }
        sets = {
            sid: {"name": text[s["Name"]], "bonus": {k: v for k, v in s["SetBonusProps"].items()}, "image": picture(s["Icon"])}
            for sid, s in raw["equipments"]["Suits"].items() if s["Name"] in text
        }
        discs = {i: [str(d["SuitId"]), d["Rarity"] + 1] for i, d in raw["equipments"]["Items"].items() if str(d["SuitId"]) in sets}
        formats = {p: "%" in raw["property"][p]["Format"] for p in PROPERTIES if p in raw["property"]}
        if any(formats[p] != percent for p, (_, percent) in PROPERTIES.items() if p in formats):
            raise ValueError("a stat changed between a number and a percentage")
    except (KeyError, TypeError, IndexError, ValueError, AttributeError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    return {"agents": agents, "engines": engines, "sets": sets, "discs": discs,
            "properties": {p: {"name": name, "percent": percent} for p, (name, percent) in PROPERTIES.items()}}


def stat(value: dict[str, Any]) -> list[Any]:
    return [str(value["PropertyId"]), value["PropertyValue"]]


def picture(path: str) -> str:
    if not path.startswith("/ui/zzz/") or ".." in path:
        raise ValueError(f"unexpected image path {path!r}")
    return path


def validate(data: dict[str, Any]) -> None:
    if len(data["agents"]) < 60 or len(data["engines"]) < 95 or len(data["sets"]) < 28:
        raise SourceError("far fewer entries than expected")
    if {a["path"] for a in data["agents"].values()} - {e["path"] for e in data["engines"].values()}:
        raise SourceError("a specialty has agents but no W-Engines")
    if {s for s, _ in data["discs"].values()} != set(data["sets"]):
        raise SourceError("discs and sets don't match")
    if any(len(a["stats"]["promotion"]) != 6 or len(a["stats"]["core"]) != 7 for a in data["agents"].values()):
        raise SourceError("an agent's stats have a different shape")


def assets(inputs: dict[str, Any]) -> dict[str, str]:
    """Every game image TrailNet shows. This and `images.ts` are the only places that know about images."""
    data = inputs.get("resources") or {}
    files = {f"character/{i}.png": a["images"]["icon"] for i, a in data.get("agents", {}).items()}
    # The full art is over a megabyte each, too much for a page that lists everyone. The site has a smaller crop under a matching name.
    files |= {f"card/{i}.png": a["images"]["icon"].replace("IconRoleCircle", "IconRoleSelect") for i, a in data.get("agents", {}).items()}
    files |= {f"preview/{i}.png": a["images"]["preview"] for i, a in data.get("agents", {}).items()}
    files |= {f"cone/{i}.png": e["image"] for i, e in data.get("engines", {}).items()}
    files |= {f"set/{i}.png": s["image"] for i, s in data.get("sets", {}).items()}
    return {name: IMAGES + path for name, path in files.items()}
