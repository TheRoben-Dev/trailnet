"""Dimbreath/turnbasedgamedata: mission names, order and prerequisites."""

from __future__ import annotations

import re
from collections import defaultdict
from typing import Any

import httpx

from trailnet.games import SourceError

PROJECT = "Dimbreath%2Fturnbasedgamedata"
API = f"https://gitlab.com/api/v4/projects/{PROJECT}/repository"
KINDS = {"Main": "main", "Gap": "continuance", "Companion": "companion", "Branch": "side"}
LABELS = {
    "main": "Trailblaze", "trial": "Trial of Equilibrium", "continuance": "Trailblaze Continuance",
    "companion": "Companion", "side": "Adventure",
}
TRIAL = 100000
EVENTS = 8_000_000  # Ids from here on belong to limited-time events.


SCHEMA = 1


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    response = client.get(f"{API}/commits", params={"per_page": 1})
    response.raise_for_status()
    commit = response.json()[0]["id"]
    if previous and previous.get("commit") == commit and previous.get("schema") == SCHEMA:
        return previous

    def table(path: str) -> Any:
        r = client.get(f"https://gitlab.com/Dimbreath/turnbasedgamedata/-/raw/{commit}/{path}", timeout=180)
        r.raise_for_status()
        return r.json()

    missions, chapters = table("ExcelOutput/MainMission.json"), table("ExcelOutput/MissionChapterConfig.json")
    version = table("ExcelOutput/MissionVersionConst.json")
    return {**normalize(missions, chapters, version, table("TextMap/TextMapEN.json")), "commit": commit, "schema": SCHEMA}


def clean(value: str | None) -> str | None:
    if not value:
        return None
    value = re.sub(r"<[^>]+>", "", value).replace("\\n", " ").replace("{NICKNAME}", "Trailblazer")
    return None if "{" in value else value.strip() or None


def normalize(missions: list[Any], chapters: list[Any], version: list[Any], names: dict[str, str]) -> dict[str, Any]:
    try:
        def name(row: dict[str, Any], key: str) -> str | None:
            return clean(names.get(str(row[key]["Hash"]))) if key in row else None

        rows = {m["MainMissionID"]: m for m in missions if m["Type"] in KINDS and m["MainMissionID"] < EVENTS}
        titles = {i: name(m, "Name") for i, m in rows.items()}
        chapter_names = {c["ID"]: name(c, "ChapterName") for c in chapters}
        code = str(version[0]["ID"])
        game_version = f"{code[0]}.{code[1:].rstrip('0') or '0'}"

        def startable(m: dict[str, Any]) -> bool:
            return any(p["Type"] != "Manual" for p in m["TakeParam"])

        # Steps with the same chapter and title are one mission to the player.
        group: dict[int, str] = {}
        members: dict[tuple[Any, ...], list[int]] = defaultdict(list)
        for i, m in rows.items():
            if titles[i] and startable(m):
                members[(m["Type"], m.get("ChapterID"), titles[i])].append(i)
        for ids in members.values():
            for i in ids:
                group[i] = f"m{min(ids)}"

        def before(i: int, seen: set[int]) -> set[str]:
            """The missions right before this one, looking through internal steps."""
            found: set[str] = set()
            for p in rows[i]["TakeParam"]:
                target = p.get("Value")
                if p["Type"] not in {"MultiSequence", "SequenceNextDay"} or target not in rows or target in seen:
                    continue
                seen.add(target)
                found |= {group[target]} if target in group else before(target, seen)
            return found

        def rooted(i: int, seen: set[int]) -> bool:
            """Whether everything that leads here is known. If not, it can't be placed in the story."""
            for p in rows[i]["TakeParam"]:
                if p["Type"] not in {"MultiSequence", "SequenceNextDay", "PlayerLevel", "Auto"}:
                    return False
                target = p.get("Value")
                if p["Type"] in {"MultiSequence", "SequenceNextDay"}:
                    if target not in rows or (target not in group and target not in seen and not rooted(target, seen | {i})):
                        return False
            return True

        points = {}
        for (kind, chapter, title), ids in members.items():
            pid = group[ids[0]]
            if not any(rooted(i, {i}) for i in ids):
                continue
            requires = set().union(*(before(i, {i}) for i in ids)) - {pid}
            levels = [p["Value"] for i in ids for p in rows[i]["TakeParam"] if p["Type"] == "PlayerLevel"]
            point: dict[str, Any] = {
                "id": pid, "title": title, "kind": "trial" if chapter == TRIAL else KINDS[kind],
                "chapter": f"c{chapter}" if chapter_names.get(chapter) else None, "requires": sorted(requires),
            }
            if any(rows[i]["TakeOperation"] == "Or" for i in ids) and len(requires) > 1:
                point["any"] = True
            if levels:
                point["level"] = max(levels)
            points[pid] = point
        # Dropping a mission may leave others without their prerequisite, so they go too.
        while gone := [k for k, p in points.items() if set(p["requires"]) - set(points)]:
            for k in gone:
                del points[k]
    except (KeyError, TypeError, IndexError, ValueError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error

    order = topological(points)
    used = {p["chapter"] for p in points.values() if p["chapter"]}
    out = []
    for cid in used:
        inside = [p for p in points.values() if p["chapter"] == cid]
        kinds = {p["kind"] for p in inside}
        out.append({"id": cid, "title": chapter_names[int(cid[1:])], "order": min(order[p["id"]] for p in inside),
                    "kind": sorted(kinds, key=list(LABELS).index)[0]})
    for pid, point in points.items():
        point["order"] = order[pid]
    return {
        "gameVersion": game_version, "points": sorted(points.values(), key=lambda p: p["order"]),
        "chapters": sorted(out, key=lambda c: c["order"]), "kinds": LABELS,
    }


def topological(points: dict[str, Any]) -> dict[str, int]:
    """A stable order where every mission follows its prerequisites. Drops links that would make a loop."""
    order: dict[str, int] = {}
    state: dict[str, int] = {}
    for root in sorted(points, key=lambda p: (points[p]["kind"] != "main", int(p[1:]))):
        stack = [(root, iter(list(points[root]["requires"])))]
        if root in state:
            continue
        state[root] = 1
        while stack:
            at, rest = stack[-1]
            following = next(rest, None)
            if following is None:
                state[at] = 2
                order[at] = len(order)
                stack.pop()
            elif state.get(following) == 1:
                points[at]["requires"].remove(following)
            elif following not in state:
                state[following] = 1
                stack.append((following, iter(list(points[following]["requires"]))))
    return order


def validate(data: dict[str, Any]) -> None:
    ids = {p["id"] for p in data["points"]}
    main = [p for p in data["points"] if p["kind"] == "main"]
    if len(main) < 100 or len(ids) != len(data["points"]):
        raise SourceError(f"only {len(main)} story missions")
    if any(set(p["requires"]) - ids for p in data["points"]):
        raise SourceError("a prerequisite points to a missing mission")
    if sum(not p["requires"] for p in main) > 5:
        raise SourceError("the story is not connected")
