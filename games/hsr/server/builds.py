"""fribbels/hsr-optimizer (MIT): stat weights, sets, main stats and teams, read at one commit."""

from __future__ import annotations

import hashlib
import json
import logging
from typing import Any

import httpx

from trailnet.games import SourceError

from .tsliteral import Unsupported, declarations, evaluate, obj, text

log = logging.getLogger("trailnet.hsr.builds")
REPO = "fribbels/hsr-optimizer"
API, RAW = f"https://api.github.com/repos/{REPO}", f"https://raw.githubusercontent.com/{REPO}"
CHARACTERS, CONES = "src/lib/conditionals/character/", "src/lib/conditionals/lightcone/"
SHARED = ("src/lib/constants/constants.ts", "src/lib/scoring/scoringConstants.ts")
GAME_DATA = "src/data/game_data.json"
SLOTS = {"Body": "body", "Feet": "feet", "PlanarSphere": "sphere", "LinkRope": "rope"}
SIMULATIONS = {"simulation": "dps", "supportSimulation": "support", "healSimulation": "heal", "shieldSimulation": "shield"}
PARSER_VERSION = 3

# The optimizer's stat names, as the game's own property ids.
STATS = {
    "SPD%": "SpeedAddedRatio", "ATK%": "AttackAddedRatio", "ATK": "AttackDelta", "HP%": "HPAddedRatio", "HP": "HPDelta",
    "DEF%": "DefenceAddedRatio",
    "DEF": "DefenceDelta", "SPD": "SpeedDelta", "CRIT Rate": "CriticalChanceBase", "CRIT DMG": "CriticalDamageBase",
    "Effect Hit Rate": "StatusProbabilityBase", "Effect RES": "StatusResistanceBase", "Break Effect": "BreakDamageAddedRatioBase",
    "Energy Regeneration Rate": "SPRatioBase", "Outgoing Healing Boost": "HealRatioBase",
    "Physical DMG Boost": "PhysicalAddedRatio", "Fire DMG Boost": "FireAddedRatio", "Ice DMG Boost": "IceAddedRatio",
    "Lightning DMG Boost": "ThunderAddedRatio", "Wind DMG Boost": "WindAddedRatio", "Quantum DMG Boost": "QuantumAddedRatio",
    "Imaginary DMG Boost": "ImaginaryAddedRatio",
}


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    response = client.get(f"{API}/git/trees/main", params={"recursive": "1"}, headers={"Accept": "application/vnd.github+json"})
    response.raise_for_status()
    tree = response.json()
    if tree.get("truncated"):
        raise SourceError("the file list was cut off")
    commit = client.get(f"{API}/commits/main", headers={"Accept": "application/vnd.github.sha"})
    commit.raise_for_status()
    blobs = {t["path"]: t["sha"] for t in tree["tree"] if t["type"] == "blob"}
    wanted = [p for p in blobs if p.endswith(".ts") and p.startswith((CHARACTERS, CONES)) and ".test." not in p]
    wanted += [*SHARED, GAME_DATA]
    missing = [p for p in wanted if p not in blobs]
    if missing:
        raise SourceError(f"files moved: {missing}")
    state = hashlib.sha256(json.dumps([PARSER_VERSION, sorted((p, blobs[p]) for p in wanted)]).encode()).hexdigest()
    if previous and previous.get("state") == state:
        return previous
    sources = {}
    for path in wanted:
        raw = client.get(f"{RAW}/{commit.text.strip()}/{path}")
        raw.raise_for_status()
        sources[path] = raw.content
    return {**normalize(sources), "state": state, "commit": commit.text.strip()}


def normalize(sources: dict[str, bytes]) -> dict[str, Any]:
    game = json.loads(sources[GAME_DATA])
    released = {k for k, c in game["characters"].items() if c["unreleased"] is False}
    cones = {k for k, c in game["lightCones"].items() if c["unreleased"] is False}
    constants = declarations(sources[SHARED[0]])
    try:
        scope: dict[str, Any] = {k: evaluate(constants[k], {}) for k in ("Stats", "Sets", "Parts")}
        spreads: dict[str, Any] = {}
        for name, node in declarations(sources[SHARED[1]]).items():
            if name.startswith("SPREAD_"):
                spreads[name] = evaluate(node, {**scope, **spreads})
    except (KeyError, Unsupported) as error:
        raise SourceError(f"shared constants changed: {error}") from error

    parsed = {p: declarations(s) for p, s in sources.items() if p.startswith((CHARACTERS, CONES))}
    configs: dict[str, tuple[str, str]] = {}  # export name to (id, path)
    for path, names in parsed.items():
        for name, node in names.items():
            if node.type != "object":
                continue
            try:
                found = obj(node, strings(names), {"id"}).get("id")
            except Unsupported:
                continue
            if isinstance(found, str):
                configs[name] = (found, path)
                scope[name] = {"id": found}
    for name, (_, path) in configs.items():
        if path.startswith(CHARACTERS):
            try:
                scope[name]["defaultLightCone"] = obj(parsed[path][name], scope, {"defaultLightCone"})["defaultLightCone"]
            except (Unsupported, KeyError):
                log.warning("%s has no readable light cone", name)

    problems: dict[str, str] = {}
    result: dict[str, Any] = {}
    for name, (cid, path) in sorted(configs.items(), key=lambda x: x[1][0]):
        if not path.startswith(CHARACTERS) or cid not in released:
            continue
        try:
            result[cid] = character(parsed[path], scope, spreads, released, cones, scope[name].get("defaultLightCone"))
        except (Unsupported, KeyError, TypeError) as error:
            problems[cid] = f"{type(error).__name__}: {error}"
            log.warning("no recommendation for %s: %s", cid, problems[cid])
    return {
        "characters": result, "problems": problems,
        "released": {
            k: {"name": c["name"], "rarity": c["rarity"], "path": c["path"], "element": c["element"]}
            for k, c in game["characters"].items() if k in released
        },
    }


def strings(names: dict[str, Any]) -> dict[str, Any]:
    """A file's own string constants, which some ids are written as."""
    return {k: evaluate(v, {}) for k, v in names.items() if v.type in {"string", "as_expression"} and text(v)[0] in "'\""}


def pairs(*stats: str) -> list[dict[str, Any]]:
    """`relics2pByStats(...)`: any two 2-piece sets that give one of these stats."""
    return [{"stat": STATS[s]} for s in stats]


def character(
    names: dict[str, Any], scope: dict[str, Any], spreads: dict[str, Any], released: set[str], cones: set[str], cone: str | None,
) -> dict[str, Any]:
    body = names["scoring"].child_by_field_name("body").named_children[0]
    core = obj(body, scope, {"stats", "parts"})
    weights = {STATS[s]: w for s, w in core["stats"].items() if s in STATS and w}
    if not weights:
        raise Unsupported("every weight is zero")
    inverse = {scope["Parts"][k]: v for k, v in SLOTS.items()}
    parts = {inverse[slot]: [STATS[s] for s in mains] for slot, mains in core["parts"].items()}
    variants = []
    for name, role in SIMULATIONS.items():
        if name not in names or f"{name}: " not in text(body):
            continue
        simulation = names[name].child_by_field_name("body").named_children[0]
        plain: dict[str, Any] = dict.fromkeys(spreads, [])
        keys = {"substats", "teammates", "leaderboardTeams", "relicSets", "ornamentSets"}
        scope = {**scope, "relics2pByStats": pairs}
        everything = obj(simulation, {**scope, **spreads}, keys)
        own = obj(simulation, {**scope, **plain}, {"relicSets", "ornamentSets"})
        variants.append({
            "role": role,
            "substats": [STATS[s] for s in everything.get("substats", []) if s in STATS],
            "sets": tagged(own["relicSets"], everything["relicSets"]),
            "planars": tagged(own["ornamentSets"], everything["ornamentSets"]),
            "teams": teams(everything, released, cones),
            "speed": speed(simulation, scope),
        })
    return {"weights": weights, "mains": parts, "cone": cone if cone in cones else None, "variants": variants}


def speed(simulation: Any, scope: dict[str, Any]) -> float | None:
    """The speed the source won't score a build below. Few characters have one, and it's not worth losing the rest over."""
    try:
        marks = obj(simulation, scope, {"hardBreakpoints"}).get("hardBreakpoints") or []
        return max((float(m["threshold"]) for m in marks if m["stat"] == scope["Stats"]["SPD"]), default=None)
    except (Unsupported, KeyError, TypeError, ValueError) as error:
        log.warning("a speed target could not be read: %s", error)
        return None


def tagged(own: list[Any], every: list[Any]) -> list[dict[str, Any]]:
    """Sets named for this character come first. The shared lists of acceptable alternatives follow."""
    out, seen = [], set()
    for source, alternative in ((own, False), (every, True)):
        for item in source:
            parts = item if isinstance(item, list) else [item]
            stats = [p["stat"] for p in parts if isinstance(p, dict)]
            names = list(dict.fromkeys(p for p in parts if isinstance(p, str)))
            key = (*names, *stats)
            if key not in seen:
                seen.add(key)
                out.append({"names": names, "pairStats": stats, "alternative": alternative})
    return out


def teams(simulation: dict[str, Any], released: set[str], cones: set[str]) -> list[list[dict[str, Any]]]:
    raw = [[{"id": m["characterId"], "cones": [m["lightCone"]]} for m in simulation.get("teammates", [])]]
    raw += [[{"id": m["characterId"], "cones": m["lightCones"]} for m in t["teammates"]]
            for t in simulation.get("leaderboardTeams", [])]
    out, seen = [], set()
    for team in raw:
        members = tuple(sorted(m["id"] for m in team))
        if len(team) != 3 or members in seen or not set(members) <= released:
            continue
        seen.add(members)
        out.append([{"id": m["id"], "cones": [c for c in m["cones"] if c in cones]} for m in team])
    return out


def validate(data: dict[str, Any]) -> None:
    count = len(data["characters"])
    if count < 60 or len(data["problems"]) > count / 4:
        raise SourceError(f"only {count} characters could be read, {len(data['problems'])} failed")
    for cid, c in data["characters"].items():
        if any(not 0 <= w <= 1 for w in c["weights"].values()) or set(c["mains"]) != set(SLOTS.values()):
            raise SourceError(f"{cid} has invalid weights or main stats")
