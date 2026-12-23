"""Mar-7th/StarRailRes: the names of the achievements, and which ones the game keeps secret."""

from __future__ import annotations

from typing import Any

import httpx
from trailnet_shared import achievements, notices

from trailnet.games import SourceError

from .resources import get

SCHEMA = 1


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    info = get(client, "info.json")
    if previous and previous["timestamp"] == info["timestamp"] and previous.get("schema") == SCHEMA:
        return previous
    data = normalize(get(client, "index_new/en/achievements.json"))
    return {**data, "gameVersion": ".".join(info["version"].split(".")[:2]), "timestamp": info["timestamp"], "schema": SCHEMA}


def normalize(raw: dict[str, Any]) -> dict[str, Any]:
    items = []
    try:
        for aid, a in raw.items():
            name, about = achievements.readable(a["title"]), achievements.readable(a["desc"])
            if name:
                secret = {"secret": True} if a["hide"] else {}
                items.append({"id": aid, "name": name, **({"about": about} if about else {}), "group": a["series_id"], **secret})
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    return {"items": items}


def validate(data: dict[str, Any]) -> None:
    if len(data["items"]) < 1800:
        raise SourceError("far fewer achievements than expected")
    if not any(i.get("secret") for i in data["items"]):
        raise SourceError("no achievement is marked as secret any more")


def build(source: dict[str, Any], rules: dict[str, Any], roster: dict[str, Any], quests: dict[str, Any], terms: dict[str, Any]) -> dict[str, Any]:
    newest = notices.newest(quests)
    listed = {g["id"] for g in rules["groups"]}
    added = {n: point for span, point in rules["added"].items() for n in numbers(str(span))}

    def story(item: dict[str, Any], _: str) -> Any:
        """The fourth and fifth digit say which version brought it, and no achievement tells more than that version's story."""
        aid = item["id"]
        return added.get(int(aid[3:5]), newest) if item["group"] in listed and len(aid) == 7 and aid.isdigit() else newest

    tag = notices.tagger(roster, quests, terms, newest)
    return {**achievements.build(source["items"], rules["groups"], rules["safe"], tag, story), "manual": rules["manual"], "version": source["gameVersion"]}


def numbers(span: str) -> range:
    first, _, last = span.partition("-")
    return range(int(first), int(last or first) + 1)
