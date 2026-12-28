"""Dimbreath/turnbasedgamedata: the books, character stories, relic stories and archive entries that can be read in the game.

`normalize` keeps the texts as the game has them. `entries` puts them on the shelves of the Lore page, and content/entries.yaml
says what each one waits for. A text that isn't placed there, such as a book newer than the list, is left out.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable
from typing import Any

import httpx

from trailnet.games import SourceError
from trailnet.lore import Part, Terms, entry, every

from .quests import API

SCHEMA = 1
TABLES = (
    "BookSeriesConfig", "LocalbookConfig", "StoryAtlas", "StoryAtlasTextmap", "RelicSetConfig", "RelicDataInfo", "NounAtlas",
    "RogueAeonStoryConfig", "AtlasUnlockData", "ChronicleConclusion",
)
PIECES = ("HEAD", "HAND", "BODY", "FOOT", "NECK", "OBJECT")
KINDS = {1: "concept", 2: "aeon", 3: "faction"}
Data = dict[str, Any]


def fetch(client: httpx.Client, previous: Data | None) -> Data:
    response = client.get(f"{API}/commits", params={"per_page": 1})
    response.raise_for_status()
    commit = response.json()[0]["id"]
    if previous and previous.get("commit") == commit and previous.get("schema") == SCHEMA:
        return previous

    def table(path: str) -> Any:
        r = client.get(f"https://gitlab.com/Dimbreath/turnbasedgamedata/-/raw/{commit}/{path}", timeout=180)
        r.raise_for_status()
        return r.json()

    tables = {t: table(f"ExcelOutput/{t}.json") for t in TABLES}
    return {**normalize(tables, table("TextMap/TextMapEN.json")), "commit": commit, "schema": SCHEMA}


def normalize(tables: dict[str, list[Data]], texts: dict[str, str]) -> Data:
    def text(row: Data, key: str) -> str:
        """Most columns hold the hash of a text. Relics hold its name, and the hash is made from that."""
        value = row.get(key)
        return texts.get(str(value["Hash"] if isinstance(value, dict) else xxh64(str(value).encode()))) or "" if value else ""

    try:
        series = {s["BookSeriesID"]: s for s in tables["BookSeriesConfig"] if s.get("IsShowInBookshelf")}
        books = [
            {"id": b["BookID"], "series": b["BookSeriesID"], "volume": text(b, "BookInsideName"), "text": text(b, "BookContent"),
             "title": text(s, "BookSeries"), "about": text(s, "BookSeriesComments"), "world": s["BookSeriesWorld"]}
            for b in sorted(tables["LocalbookConfig"], key=lambda b: (b["BookSeriesID"], b["BookSeriesInsideID"]))
            if (s := series.get(b["BookSeriesID"]))
        ]
        heads = {s["StoryID"]: text(s, "StoryName") for s in tables["StoryAtlasTextmap"]}
        characters: dict[str, list[Data]] = defaultdict(list)
        for s in sorted(tables["StoryAtlas"], key=lambda s: (s["AvatarID"], s["StoryID"])):
            characters[str(s["AvatarID"])].append({"title": heads.get(s["StoryID"], ""), "text": text(s, "Story"), "unlock": s.get("Unlock")})
        released = {s["SetID"]: text(s, "SetName") for s in tables["RelicSetConfig"] if s.get("Release")}
        sets: dict[str, Data] = {str(i): {"name": name, "pieces": []} for i, name in released.items()}
        for r in sorted(tables["RelicDataInfo"], key=lambda r: PIECES.index(r["Type"])):
            if r["SetID"] in released:
                sets[str(r["SetID"])]["pieces"].append(
                    {"title": text(r, "BGStoryTitle") or text(r, "RelicName"), "text": text(r, "BGStoryContent")})
        nouns = [
            {"id": n["ID"], "kind": KINDS[n["Type"]], "title": text(n, "NounTitle"), "text": text(n, "NounDesc"), "unlock": n.get("Unlock")}
            for n in sorted((n for n in tables["NounAtlas"] if not n.get("IsIntroPage")), key=lambda n: n["ID"])
        ]
        notes = [{"title": text(n, "AeonStory_Name"), "text": text(n, "AeonStory")} for n in tables["RogueAeonStoryConfig"]]
        unlocks: dict[str, int | None] = {}
        for u in tables["AtlasUnlockData"]:
            [on] = u["Conditions"]
            value = int(on["Param"])
            # Levels aren't part of the story. A step of a mission counts as the whole mission.
            unlocks[str(u["UnlockID"])] = {"FinishMainMission": value, "FinishSubMission": value // 100, "AvatarLevel": 0}.get(on["Type"])
        chronicle = {f"m{c['MissionID']}": text(c, "MissionConclusion") for c in tables["ChronicleConclusion"]}
    except (KeyError, TypeError, ValueError, AttributeError) as error:
        raise SourceError(f"unexpected schema: {error!r}") from error
    return {"books": books, "characters": dict(characters), "sets": sets, "nouns": nouns, "notes": notes, "unlocks": unlocks,
            "chronicle": chronicle}


def validate(data: Data) -> None:
    empty = sum(not b["text"] for b in data["books"])
    if len(data["books"]) < 800 or empty > 20 or len(data["characters"]) < 80 or len(data["nouns"]) < 80 or len(data["chronicle"]) < 300:
        raise SourceError("far fewer texts than expected")
    if sum(bool(p["text"]) for s in data["sets"].values() for p in s["pieces"]) < 150:
        raise SourceError("the relic stories are gone")


def tags(rules: Data) -> dict[str, dict[str, Any]]:
    """Every requirement in content/entries.yaml, for the check that they name real missions."""
    return {
        "a book from": {str(r["from"]): r["req"] for r in rules["books"]}, "the stories of": rules["characters"] | rules["groups"],
        "the archive entry": {str(k): v for k, v in rules["nouns"].items()}, "the word": rules["terms"],
        "the mission": rules["missions"],
    }


def entries(
    data: Data, rules: Data, quests: Data, characters: dict[str, Data], sets: dict[str, Data], words: dict[str, Any],
    open_tag: Callable[[Any], Any],
) -> list[Data]:
    points = {p["id"]: p for p in quests["points"]}
    names = {c["name"]: c["req"] for c in characters.values() if c["req"] is not None}
    terms = Terms({k: open_tag(v) for k, v in {**names, **words, **rules["terms"]}.items()})

    def unlock(value: Any) -> tuple[bool, Any]:
        """Whether a text can be read at all, and after which mission. The game's own rule."""
        if value is None:
            return True, None
        mission = data["unlocks"].get(str(value))
        if mission == 0:
            return True, None
        tag = rules["missions"].get(f"m{mission}", f"m{mission}")
        return tag in points, tag

    def add(key: str, shelf: str, title: str, about: str, parts: list[Part], req: Any, refs: tuple[str, ...] = ()) -> None:
        said = terms.req(title, about, *(t for _, text, gate in parts if gate is None for t in (text,)))
        # A part with a gate of its own is read for names on its own.
        parts = [(h, t, gate if gate is None else every(gate, terms.req(h or "", t))) for h, t, gate in parts]
        node = entry(key, shelf, title, about, parts, every(req, said), refs)
        if node["blocks"]:
            out.append(node)

    out: list[Data] = []

    # The archive: gods, factions and things, with Herta's notes on each Aeon.
    base: dict[str, Data] = {}
    more: dict[str, list[Part]] = defaultdict(list)
    for n in data["nouns"]:
        known, tag = unlock(n["unlock"])
        placed = n["id"] in rules["nouns"]
        if not known or (n["unlock"] is None and not placed):
            continue
        tag = every(tag, open_tag(rules["nouns"][n["id"]]) if placed else None)
        if n["title"] in base and tag is not None:
            more[n["title"]].append(("Later", n["text"], tag))
        elif n["title"] not in base:
            base[n["title"]] = {**n, "tag": tag}
    for title, n in base.items():
        path = title.split(" the ")[-1]
        notes: list[Part] = [(None, x["text"], None) for x in data["notes"] if n["kind"] == "aeon" and x["title"].endswith(f"The {path}")]
        if notes:
            notes[0] = ("From Herta's notes", notes[0][1], None)
        shelf = {"concept": "archive", "aeon": "aeons", "faction": "factions"}[n["kind"]]
        add(f"noun/{n['id']}", shelf, title, "", [(None, n["text"], None), *notes, *more[title]], n["tag"])

    # Books, one entry per series. Volumes that wait for different missions become entries of their own.
    volumes: dict[tuple[int, str], list[Data]] = defaultdict(list)
    for b in data["books"]:
        rule = next((r for r in rules["books"] if r["world"] == b["world"] and r["from"] <= b["id"] <= r["to"]), None)
        if rule and b["text"]:
            volumes[(b["series"], str(rule["req"]))].append({**b, "shelf": rules["worlds"][b["world"]]})
    started: set[int] = set()
    for (number, req), group in volumes.items():
        first = group[0]
        parts: list[Part] = [(b["volume"] if len(group) > 1 else None, b["text"], None) for b in group]
        title = first["title"] if number not in started else f"{first['title']} (continued)"
        started.add(number)
        add(f"book/{number}/{req}", first["shelf"], title, first["about"], parts, req)

    # What the game's own log says about each mission, once it is finished.
    for chapter in sorted(quests["chapters"], key=lambda c: c["order"]):
        done = sorted((p for p in points.values() if p["chapter"] == chapter["id"] and data["chronicle"].get(p["id"])), key=lambda p: p["order"])
        if done:
            add(f"chronicle/{chapter['id']}", "chronicle", chapter["title"], "",
                [(p["title"], data["chronicle"][p["id"]], p["id"]) for p in done], done[0]["id"])

    for cid, stories in data["characters"].items():
        c = characters.get(cid)
        rule = rules["characters"].get(cid, rules["groups"].get(cid[:2]))
        if c is None or rule is None:
            continue
        pages: list[Part] = []
        for s in stories:
            known, tag = unlock(s["unlock"])
            if known and s["text"]:
                pages.append((s["title"] if tag is None else f"{s['title']} (later)", s["text"], tag))
        add(f"character/{cid}", "characters", c["name"], c["path"], pages, every(c["req"], open_tag(rule)), (f"char:{cid}",))

    for sid, s in data["sets"].items():
        if sid in sets and (pieces := [(p["title"], p["text"], None) for p in s["pieces"]]):
            add(f"set/{sid}", "relics", s["name"], "", pieces, open_tag(sets[sid]["req"]), (f"set:{sid}",))
    return out


MASK = (1 << 64) - 1
P1, P2, P3, P4, P5 = 0x9E3779B185EBCA87, 0xC2B2AE3D27D4EB4F, 0x165667B19E3779F9, 0x85EBCA77C2B2AE63, 0x27D4EB2F165667C5


def xxh64(data: bytes) -> int:
    """XXH64 without a seed: how the game turns a text's name into its key."""
    def rotate(x: int, r: int) -> int:
        return (x << r | x >> (64 - r)) & MASK

    def mix(acc: int, lane: int) -> int:
        return rotate((acc + lane * P2) & MASK, 31) * P1 & MASK

    def word(at: int, size: int = 8) -> int:
        return int.from_bytes(data[at : at + size], "little")

    end, i = len(data), 0
    h = P5
    if end >= 32:
        v = [(P1 + P2) & MASK, P2, 0, -P1 & MASK]
        while i <= end - 32:
            v = [mix(a, word(i + 8 * k)) for k, a in enumerate(v)]
            i += 32
        h = sum(rotate(a, r) for a, r in zip(v, (1, 7, 12, 18), strict=True)) & MASK
        for a in v:
            h = ((h ^ mix(0, a)) * P1 + P4) & MASK
    h = (h + end) & MASK
    while i + 8 <= end:
        h = (rotate(h ^ mix(0, word(i)), 27) * P1 + P4) & MASK
        i += 8
    if i + 4 <= end:
        h = (rotate(h ^ (word(i, 4) * P1 & MASK), 23) * P2 + P3) & MASK
        i += 4
    for byte in data[i:]:
        h = rotate(h ^ (byte * P5 & MASK), 11) * P1 & MASK
    h = (h ^ h >> 33) * P2 & MASK
    h = (h ^ h >> 29) * P3 & MASK
    return h ^ h >> 32
