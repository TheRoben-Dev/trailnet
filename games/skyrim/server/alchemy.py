"""Alchemy ingredients and their four effects each."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

from .wiki import category, field, plain, slug

FROM = {"Skyrim: Ingredients": "", "Dawnguard: Ingredients": "Dawnguard", "Dragonborn: Ingredients": "Dragonborn"}
Data = dict[str, Any]


def fetch(client: httpx.Client, _: Data | None) -> Data:
    return {"ingredients": ingredients({name: category(client, name) for name in FROM})}


def ingredients(pages: dict[str, dict[str, str]]) -> list[Data]:
    out: dict[str, Data] = {}
    for name, origin in FROM.items():
        for title, text in pages.get(name, {}).items():
            effects = [plain(field(text, f"effect{n}")) for n in range(1, 5)]
            if not all(effects):
                continue
            called = plain(field(text, "name")) or re.sub(r"\s*\(.*\)$", "", title)
            value = re.search(r"\d+", field(text, "value"))
            out.setdefault(slug(called), {"id": slug(called), "name": called, "from": origin, "effects": effects, "value": int(value[0]) if value else 0})
    return sorted(out.values(), key=lambda i: str(i["name"]))


def validate(data: Data) -> None:
    if len(data["ingredients"]) < 90:
        raise SourceError(f"only {len(data['ingredients'])} ingredients")
