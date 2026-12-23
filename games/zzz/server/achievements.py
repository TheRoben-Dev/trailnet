"""The names of the achievements, from the client's tables."""

from __future__ import annotations

from typing import Any

import httpx
from trailnet_shared import achievements, notices

from trailnet.games import SourceError

from . import tables

TABLE, SCHEMA = "AchievementTemplateTb", 1
KNOWN: dict[str, list[tables.Row]] = {TABLE: [
    {"id": 1001001, "name": "AchievementName_1001001", "about": "AchievementDes_1001001", "group": 4002},
    {"id": 4001001, "name": "AchievementName_4001001", "about": "AchievementDes_4001001", "group": 4001},
]}
FILES = [tables.path(TABLE), tables.TEXT]


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    now = tables.stamps(client, FILES)
    if tables.current(previous, now, SCHEMA):
        assert previous
        return previous
    return {**normalize({TABLE: tables.rows(client, TABLE)}, tables.get(client, tables.TEXT)), "stamps": now, "schema": SCHEMA}


def normalize(raw: dict[str, list[tables.Row]], text: dict[str, str]) -> dict[str, Any]:
    try:
        items, groups = [], []
        for r in tables.columns(raw[TABLE], KNOWN[TABLE]):
            name, about = (achievements.readable(text.get(r[k], "")) for k in ("name", "about"))
            if name:  # A few rows have no text yet.
                items.append({"id": str(r["id"]), "name": name, **({"about": about} if about else {}), "group": str(r["group"])})
        for gid in sorted({i["group"] for i in items}):
            if name := achievements.readable(text.get(f"Achievement_SecondClassName_{gid}", "")):
                groups.append({"id": gid, "name": name})
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    return {"items": items, "groups": groups}


def validate(data: dict[str, Any]) -> None:
    if len(data["items"]) < 750 or len(data["groups"]) < 15:
        raise SourceError("far fewer achievements than expected")


def build(source: dict[str, Any], rules: dict[str, Any], roster: dict[str, Any], quests: dict[str, Any], terms: dict[str, Any]) -> dict[str, Any]:
    newest = notices.newest(quests)
    first = {c["id"]: min((p for p in quests["points"] if p["chapter"] == c["id"]), key=lambda p: p["order"], default=None) for c in quests["chapters"]}
    # An achievement quotes a chapter without its number: "Cat's Lost & Found", not "Chapter 1: Cat's Lost & Found".
    chapters = {c["title"].split(": ", 1)[-1]: ({"all": p["requires"]} if p["requires"] else "open") for c in quests["chapters"] if (p := first[c["id"]])}

    def story(_: dict[str, Any], text: str) -> Any:
        """Something that happens in a chapter we know is as safe as that chapter's title. The rest waits for the newest story."""
        return None if any(title in text for title in chapters) else newest

    opened = [{**g, "open": g["id"] in rules["open"]} for g in source["groups"]]
    tag = notices.tagger(roster, quests, chapters | terms | rules["terms"], newest)
    built = achievements.build(source["items"], opened, rules["safe"], tag, story)
    return {**built, "manual": rules["manual"], "version": quests["gameVersion"]}
