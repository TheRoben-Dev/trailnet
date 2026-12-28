"""The files the web half reads, and what a player can be reminded of."""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote

from trailnet_shared import steam_news

from trailnet.games import Player, Reminder
from trailnet.lore import Terms

from . import notes, rates
from .upstream import IMAGES, picture

Data = dict[str, Any]
STEAM = 2399830


def images(creature: Data, files: dict[str, str]) -> dict[str, str]:
    """Our name for each of its pictures, and the name at the source."""
    return {f"{creature['id']}{end}-{files[name]}.png": name for name, end in zip(picture(creature["name"], files), ("", "-mask"), strict=False)}


def assets(sources: dict[str, Data]) -> dict[str, str]:
    files = sources.get("pictures", {}).get("files", {})
    all_of = {ours: name for c in sources.get("creatures", {}).get("creatures", []) for ours, name in images(c, files).items()}
    return {"cover.jpg": steam_news.cover(STEAM), **{ours: f"{IMAGES}/{quote(name)}" for ours, name in all_of.items()}}


def news(listed: list[Data], known: list[Data]) -> list[Data]:
    """content/updates.yaml says what each brought. One that isn't there is shown with its title alone."""
    out = []
    for n in listed:
        ours: Data = next((k for k in known if re.search(rf"\b{re.escape(k['match'])}\b", n["title"], re.IGNORECASE)), {})
        plain = re.sub(r"^community crunch \d+: |\s*(is|are)?\s*(now live|(out|available|live) now)\W*$", "", n["title"], flags=re.IGNORECASE).strip(" !")
        out.append({"id": n["id"], "title": ours.get("title") or plain or n["title"], "at": n["at"], "url": n["url"], "added": ours.get("added", [])})
    return out


def story(raw: Data) -> Data:
    chapters = [{"id": c["id"], "title": c["title"], "order": n, "kind": c["kind"]} for n, c in enumerate(raw["chapters"])]
    points = [
        {"id": p["id"], "title": p["title"], "kind": c["kind"], "chapter": c["id"], "order": n, "requires": p.get("after", [])}
        for n, (c, p) in enumerate((c, p) for c in raw["chapters"] for p in c["points"])
    ]
    return {"kinds": raw["kinds"], "chapters": chapters, "points": points}


def build(sources: dict[str, Data], load: Callable[[str], Any]) -> Data:
    synced, files = sources.get("creatures", {}), sources.get("pictures", {}).get("files", {})
    items = [{**c, "images": [*images(c, files)]} for c in synced.get("creatures", [])]
    return {
        "creatures": {"version": synced.get("version"), "items": items},
        "checklist": load("checklist"),
        "rates": rates.merged(load("rates"), sources.get("rates", {})),
        "entries": notes.entries(sources.get("lore", {}).get("notes", {}), load("entries"), Terms(load("spoilers"))),
        "news": news(sources.get("news", {}).get("items", []), load("updates")),
        "achievements": load("achievements"),
        "progress": story(load("story")),
    }


def reminders(files: Data, player: Player) -> list[Reminder]:
    """Young that will be grown up. The time is what the player's device worked out from their server's rates."""
    names = {c["id"]: c["name"] for c in files["creatures"]["items"]}
    out = []
    for key, value in player.facts.items():
        if not key.startswith("baby/") or not isinstance(value, str):
            continue
        try:
            baby = json.loads(value)
            at = datetime.fromtimestamp(baby["grown"] / 1000, UTC)
            name = str(baby.get("name") or names[baby["of"]])
        except (ValueError, KeyError, TypeError, OverflowError, OSError):
            continue
        out.append(Reminder(key, "nursery", name, "is grown up", at, "/ark/nursery"))
    return out
