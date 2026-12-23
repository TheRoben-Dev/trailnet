"""Banner dates, read from the notice board's channel notices."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import httpx
from trailnet_shared import notices
from trailnet_shared.banners import merge, remember
from trailnet_shared.notices import validate

from . import news

__all__ = ["banners", "fetch", "read", "validate"]
Warp = dict[str, Any]


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    data = news.fetch(client, previous)
    return {**data, "warps": remember(read(data), previous, {i["id"] for i in data["items"]}, datetime.now(UTC))}


def read(source: dict[str, Any]) -> list[Warp]:
    return []


def banners(manual: list[dict[str, Any]], source: dict[str, Any] | None, roster: dict[str, Any], story: str) -> list[dict[str, Any]]:
    found = [] if source is None else source["warps"] if "warps" in source else read(source)
    return merge(manual, found, roster, story, "https://zenless.hoyoverse.com/en-us/news")
