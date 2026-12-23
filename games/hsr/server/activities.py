"""Dimbreath/turnbasedgamedata: which elements the enemies of an activity are weak to, and when endgame cycles run."""

from __future__ import annotations

import time
from collections import Counter
from datetime import UTC, datetime
from typing import Any

import httpx

from trailnet.games import SourceError

from .quests import API

RAW = "https://gitlab.com/Dimbreath/turnbasedgamedata/-/raw"
ELEMENTS = {
    "Physical": "Physical", "Fire": "Fire", "Ice": "Ice", "Thunder": "Lightning", "Wind": "Wind", "Quantum": "Quantum",
    "Imaginary": "Imaginary",
}
MODES = {"moc": ("Maze", ""), "pf": ("Story", "Story"), "as": ("Boss", "Boss")}
# Each mode's stages, its cycles, and when those run. Then the farming stages and what stands in them.
TABLES = [
    *(f"Challenge{table}MazeConfig" for _, table in MODES.values()), *(f"Challenge{table}GroupConfig" for _, table in MODES.values()),
    *(f"ScheduleDataChallenge{schedule}" for schedule, _ in MODES.values()), "CocoonConfig", "MappingInfo", "MonsterConfig", "StageConfig",
]
FARMED = {"TYPE_RELIC": "cavern", "TYPE_WEEK": "echo"}
PAUSE = 1.0  # Seconds between files. GitLab limits how fast they may be read.
KEEP = 10  # Cycles per mode. The tables list some ahead of time, and those must not push out the current one.
SCHEMA = 2


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    response = client.get(f"{API}/commits", params={"per_page": 1, "path": "ExcelOutput"})
    response.raise_for_status()
    commit = response.json()[0]["id"]
    if previous and previous.get("commit") == commit and previous.get("schema") == SCHEMA:
        return previous
    tables = {}
    for name in TABLES:
        r = client.get(f"{RAW}/{commit}/ExcelOutput/{name}.json", timeout=180)
        r.raise_for_status()
        tables[name] = r.json()
        time.sleep(PAUSE)
    return {**normalize(tables), "commit": commit, "schema": SCHEMA}


def stamp(value: str) -> str:
    """Cycles change at 04:00 on each region's own server, so only the day is exact. It is kept as if it were UTC."""
    return datetime.strptime(value, "%Y-%m-%d %H:%M:%S").replace(tzinfo=UTC).isoformat()


def elements(names: list[str]) -> list[str]:
    return [ELEMENTS[n] for n in ELEMENTS if n in names]


def normalize(tables: dict[str, list[Any]]) -> dict[str, Any]:
    try:
        cycles = {mode: endgame(tables, schedule, table) for mode, (schedule, table) in MODES.items()}
        weak = {m["MonsterID"]: m["StanceWeakList"] for m in tables["MonsterConfig"]}
        stages = {s["StageID"]: s["MonsterList"] for s in tables["StageConfig"]}
        # The stages of the highest difficulty are the ones people farm. Lower ones have the same enemies.
        items = {m["ID"]: [i["ItemID"] for i in m.get("DisplayItemList", [])]
                 for m in sorted(tables["MappingInfo"], key=lambda m: m.get("WorldLevel", 0))}
        top = {c["ID"]: c for c in sorted(tables["CocoonConfig"], key=lambda c: c.get("WorldLevel", 0))}
        farmed = []
        for c in top.values():
            if c["CocoonType"] not in FARMED:
                continue
            listed = elements(c["DamageType"])
            enemies = [weak[m] for s in c["StageIDList"] for wave in stages.get(s, []) for m in wave.values() if m in weak]
            farmed.append({
                "id": str(c["ID"]), "kind": FARMED[c["CocoonType"]], "items": [str(i) for i in items.get(c["MappingInfoID"], [])],
                "weak": listed or common(enemies), "listed": bool(listed),
            })
    except (KeyError, TypeError, IndexError, ValueError, AttributeError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    return {"cycles": cycles, "farmed": farmed}


def endgame(tables: dict[str, list[Any]], schedule: str, table: str) -> list[dict[str, Any]]:
    runs = {s["ID"]: s for s in tables[f"ScheduleDataChallenge{schedule}"]}
    found: list[dict[str, Any]] = []
    for group in tables[f"Challenge{table}GroupConfig"]:
        run = runs.get(group.get("ScheduleDataID"))
        if not run or not run["BeginTime"] or not run["EndTime"]:
            continue
        stages: list[dict[str, Any]] = [
            {"stage": s["Floor"], "sides": [elements(s["DamageType1"]), elements(s["DamageType2"])][: s["StageNum"]]}
            for s in tables[f"Challenge{table}MazeConfig"] if s["GroupID"] == group["GroupID"]
        ]
        if stages:
            found.append({"id": str(group["GroupID"]), "from": stamp(run["BeginTime"]), "to": stamp(run["EndTime"]),
                          "stages": sorted(stages, key=lambda s: s["stage"])})
    return sorted(found, key=lambda c: c["from"])[-KEEP:]


def common(enemies: list[list[str]]) -> list[str]:
    """The elements at least half of the enemies are weak to, for stages where the game lists none."""
    count = Counter(e for weaknesses in enemies for e in set(weaknesses))
    return elements([e for e, n in count.items() if n * 2 >= len(enemies)])


def validate(data: dict[str, Any]) -> None:
    for mode, cycles in data["cycles"].items():
        if not cycles:
            raise SourceError(f"no cycles for {mode}")
        if any(not side for c in cycles for s in c["stages"] for side in s["sides"]):
            raise SourceError(f"a stage of {mode} has no weaknesses")
    if Counter(f["kind"] for f in data["farmed"])["cavern"] < 10:
        raise SourceError("far fewer farming stages than expected")
