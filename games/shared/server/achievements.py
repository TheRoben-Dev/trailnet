"""Achievements read from a game's own tables: whose names they mention, and when they stop being a spoiler."""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

from .notices import Tagger

NAME = "Trailblazer"


def readable(text: str) -> str | None:
    """The tables have places for the player's name, their character and their controls. Nothing is made up for what's left."""
    text = re.sub(r"<[^>]+>", "", text).replace("\\n", " ").replace("{NICKNAME}", NAME)
    text = re.sub(r"\{LAYOUT_MOBILE#([^}]*)\}\{LAYOUT_CONTROLLER#([^}]*)\}\{LAYOUT_KEYBOARD#([^}]*)\}", r"\1/\2/\3", text)
    text = re.sub(r"\{M#([^}]*)\}\{F#([^}]*)\}", r"\1 / \2", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text if text and "{" not in text else None


Item = dict[str, Any]


def build(items: list[Item], groups: list[Item], safe: list[str], tag: Tagger, story: Callable[[Item, str], Any]) -> Item:
    """Whatever an achievement names has to be known to the player. In a group about the story, or one we don't know,
    `story` adds how far the player has to be, unless the text is one of the `safe` ones."""
    harmless = re.compile("|".join(f"(?:{p})" for p in safe))
    known = {g["id"]: g for g in groups}
    out = []
    for item in items:
        text = f"{item['name']}\n{item.get('about', '')}"
        found = tag(text)
        group = known.get(item["group"])
        reqs = [found["req"]] if "req" in found else []
        if not (group and group.get("open")) and not harmless.fullmatch(item.get("about", "")) and (more := story(item, text)):
            reqs.append(more)
        entry = {**item, "group": item["group"] if group else "other", **({"refs": found["refs"]} if "refs" in found else {})}
        if reqs:
            entry["req"] = reqs[0] if len(reqs) == 1 else {"all": reqs}
        out.append(entry)
    used = {i["group"] for i in out}
    listed = [*({"id": g["id"], "name": g["name"]} for g in groups), {"id": "other", "name": "Other"}]
    return {"groups": [g for g in listed if g["id"] in used], "items": out}
