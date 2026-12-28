"""Banner dates, read from the notice board's channel notices.

A notice gives one period and then a sentence for each channel: "the reception rate for the limited S-Rank Agent Robin
(Ether - Defense) is significantly boosted". Rates come from content/rates.yaml.
"""

from __future__ import annotations

import hashlib
import logging
import re
from datetime import UTC, datetime
from typing import Any

import httpx
from trailnet_shared import notices
from trailnet_shared.banners import merge, remember
from trailnet_shared.notices import validate

from . import news

__all__ = ["banners", "fetch", "read", "validate"]
log = logging.getLogger("trailnet.sync")
Warp = dict[str, Any]

TITLE = re.compile(r"Limited-Time Channel|Signal Search")
SENTENCE = re.compile(r"limited S-Rank (Agent|W-Engine)s? (.+?) (?:is|are) (?:significantly )?boosted", re.IGNORECASE)
NAMED = re.compile(r"(?:^|, | and |, and )[\"“]?(?P<name>[^\"“”()]+?)[\"”]? \((?:[^()]* - )?(?P<path>[^()]+?)\)")


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    data = news.fetch(client, previous)
    return {**data, "warps": remember(read(data), previous, {i["id"] for i in data["items"]}, datetime.now(UTC))}


def read(source: dict[str, Any]) -> list[Warp]:
    """Every featured S-Rank on the board now, with names as the notice writes them."""
    started = notices.releases(source)
    out: dict[tuple[str, ...], Warp] = {}
    for item in source["items"]:
        if not TITLE.search(item["title"]):
            continue
        dates, found = (item["from"], item["to"]), False
        for line in (x for b in item["blocks"] for x in notices.lines(b)):
            text = re.sub(r"\s+", " ", notices.plain(line))
            times = [n["at"] for n in notices.flat(line) if n["t"] == "time"]
            if times and re.search("\u23f1 [–-] \u23f1|update [–-] \u23f1", text, re.IGNORECASE):
                dates = (times[0] if len(times) > 1 else started.get(notices.after(text) or "", item["from"]), times[-1])
            for sentence in SENTENCE.finditer(text):
                for named in NAMED.finditer(sentence[2]):
                    w = warp(item, sentence[1], named, *dates)
                    out[w["type"], w["name"], w["from"]] = w
                    found = True
        if not found:
            log.error("no channel could be read from the notice %s", item["id"])
    return list(out.values())


def warp(item: dict[str, Any], kind: str, named: re.Match[str], start: str, end: str) -> Warp:
    target = "character" if kind.lower() == "agent" else "cone"
    # The id is all that a hidden banner shows, so it must not be readable.
    key = hashlib.sha256(f"{target}:{named['name']}:{named['path']}:{end[:10]}".encode()).hexdigest()[:12]
    return {"id": f"w-{key}", "type": target, "name": named["name"], "path": named["path"], "from": start, "to": end, "news": item["id"]}


def banners(manual: list[dict[str, Any]], source: dict[str, Any] | None, roster: dict[str, Any], story: str) -> list[dict[str, Any]]:
    found = [] if source is None else source["warps"] if "warps" in source else read(source)
    return merge(manual, found, roster, story, "https://zenless.hoyoverse.com/en-us/news")
