"""The story's chapters and their parts in order, from the client's tables. Names and order only."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

from . import tables

ORDER = "QuestMatchVersionTemplateTb"
FILES = [tables.path(ORDER), tables.TEXT]
SCHEMA = 1
KNOWN: dict[str, list[tables.Row]] = {ORDER: [
    {"row": 3, "quests": [41601, 41611, 41612, 41613, 41621, 41622, 41623, 41624, 41631, 41632, 41633, 41641, 41642, 41643, 41651, 41690, 41600]},
    {"row": 7, "quests": [42101, 42111, 42112, 42113, 42121, 42122, 42131, 42132, 42133, 42141]},
]}
KINDS = {"main": "Main story", "special": "Special episodes"}
# The table has the parts of each chapter but not which chapter they are. The first match counts.
CHAPTERS = (
    ("1003000", "main", "Prologue: Business x Strangeness x Justness"), ("1003010", "main", "Chapter 1: Cat's Lost & Found"),
    ("1003020", "main", "Chapter 2: A Call From the Hollow's Heart"), ("402", "main", "Chapter 2 Interlude: Mission Unthinkable"),
    ("1003030", "main", "Chapter 3: The Midnight Pursuit"), ("404", "main", "Chapter 4: Tour de Inferno"),
    ("4062", "special", "Astra-nomical Moment"), ("4065", "main", "Season 1 Epilogue: Bury Your Tears With the Past (A)"),
    ("406", "main", "Chapter 5: A Storm of Falling Stars"), ("407", "main", "Season 1 Epilogue: Bury Your Tears With the Past (B)"),
    ("403", "special", "Undercover R&B"), ("405", "special", "Virtual Revenge"),
    ("408", "main", "Season 2 Chapter 1: Where Clouds Embrace the Dawn"), ("409", "main", "Season 2 Chapter 2: The Impending Crash of Waves"),
    ("413", "main", "Season 2 Chapter 3: Do Not Go Gentle Into That Good Night"), ("414", "main", "Season 2 Chapter 4: Memories of Dreams Bygone"),
    ("415", "main", "Season 2 Chapter 5: On the Precipice of the Abyss"), ("416", "main", "Season 2 Chapter 6: To Be Fuel for the Night"),
    ("417", "main", "Season 2 Interlude: Encore for an Old Dream"), ("418", "main", "Season 2 Epilogue: Eridan Sunset (A)"),
    ("419", "main", "Season 2 Epilogue: Eridan Sunset (B)"), ("421", "main", "Season 3 Chapter 1: A Sleepwalker's Confession"),
    ("422", "main", "Season 3 Chapter 2: The Long Goodbye"), ("423", "main", "Season 3 Chapter 3: Their Secret Histories"),
)
# Free time between chapters, with nothing in it that could be finished.
BETWEEN = re.compile(r"^(Intermission Reverberations|Leisurely Lull\b.*|Chapter 2 Interlude - Intermission|Epilogue)$")
VERSION = re.compile(r"_OB(\d+)\.(\d+)")


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    now = tables.stamps(client, FILES)
    if tables.current(previous, now, SCHEMA):
        assert previous
        return previous
    return {**normalize(tables.rows(client, ORDER), tables.get(client, tables.TEXT)), "stamps": now, "schema": SCHEMA}


def normalize(order: list[tables.Row], text: dict[str, str]) -> dict[str, Any]:
    points: list[dict[str, Any]] = []
    chapters: dict[str, dict[str, Any]] = {}
    seen: set[int] = set()
    last: dict[str, str] = {}  # The latest part of each line: the main story is one, and every special episode its own.
    try:
        for row in sorted(tables.columns(order, KNOWN[ORDER]), key=lambda r: r["row"]):
            for quest in row["quests"]:
                title = re.sub(r"<[^>]+>", "", text.get(f"QuestName_{quest}") or "").strip()
                if quest in seen or not title or "{" in title or BETWEEN.match(title):
                    continue
                seen.add(quest)
                start, kind, name = next((c for c in CHAPTERS if str(quest).startswith(c[0])), (str(quest)[:3], "main", "The newest chapter"))
                cid = f"c{start}"
                chapters.setdefault(cid, {"id": cid, "title": name, "order": len(points), "kind": kind})
                before = next((p for p in reversed(points) if p["chapter"] == cid), None)
                if before and before["title"] == title:
                    continue  # Steps in a row with the same name are one part to the player.
                line = kind if kind == "main" else cid
                points.append({"id": f"q{quest}", "title": title, "kind": kind, "chapter": cid, "requires": [last[line]] if line in last else [],
                               "order": len(points)})
                last[line] = f"q{quest}"
        version = max((int(m[1]), int(m[2])) for k in text for m in VERSION.finditer(k))
    except (KeyError, TypeError, IndexError, ValueError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    return {"gameVersion": f"{version[0]}.{version[1]}", "points": points, "chapters": list(chapters.values()), "kinds": KINDS}


def validate(data: dict[str, Any]) -> None:
    main = [p for p in data["points"] if p["kind"] == "main"]
    if len(main) < 90 or len({p["id"] for p in data["points"]}) != len(data["points"]):
        raise SourceError(f"only {len(main)} parts of the story")
    if sum(not p["requires"] for p in main) != 1:
        raise SourceError("the story is not connected")
