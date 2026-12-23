"""Banner dates, read from the notice board's warp notices.

Event warps have a table with the period and the featured 5★. Long-running collaboration warps are only described
in a sentence and have no end. Everything else about a warp, such as its rates, comes from content/rates.yaml.
"""

from __future__ import annotations

import hashlib
import logging
import re
from datetime import UTC, datetime
from typing import Any

import httpx
from trailnet_shared import notices
from trailnet_shared.banners import merge, moment, remember  # noqa: F401

from . import news

log = logging.getLogger("trailnet.sync")
Warp = dict[str, Any]

TITLE = re.compile(r"Event Warp|Collaboration Warp")
FEATURED = re.compile(r"5-Star (Character|Light Cone)s?$", re.IGNORECASE)
NAMED = re.compile(r"[\"“]?(?P<name>[^\"“”]+?)[\"”]? \((?P<path>[^:()]+)(?::[^()]*)?\)[\"”]?")
COLLAB = re.compile(r"(Character|Light Cone) Collaboration Warp|Collaboration (Character|Light Cone) Warp", re.IGNORECASE)
SENTENCE = re.compile(rf"drop rates? of the limited 5-star collaboration (character|light cone) {NAMED.pattern} will be boosted", re.IGNORECASE)
LASTING = 365  # The board gives notices without an end one that is years away.


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    data = news.fetch(client, previous)
    return {**data, "warps": remember(read(data), previous, {i["id"] for i in data["items"]}, datetime.now(UTC))}


def read(source: dict[str, Any]) -> list[Warp]:
    """Every featured 5★ on the board now, with names as the notice writes them."""
    started = notices.releases(source)
    out = []
    for item in source["items"]:
        if not TITLE.search(item["title"]):
            continue
        found = [w for i in range(len(item["blocks"])) for w in warps_in(item, i, started)]
        if not found:
            log.error("no banner could be read from the notice %s", item["id"])
        out += found
    unique = {(w["type"], w["name"], w["path"], w["from"]): w for w in out}
    return list(unique.values())


def warps_in(item: dict[str, Any], index: int, started: dict[str, str]) -> list[Warp]:
    block = item["blocks"][index]
    lasting = notices.days(item["from"], item["to"]) >= LASTING
    if block["t"] != "table":
        found = [m for line in notices.lines(block) for m in SENTENCE.finditer(re.sub(r"\s+", " ", notices.plain(line)))]
        # An event warp says the same above its table, but there the table has the dates.
        return [warp(item, m[1], True, m, item["from"], None if lasting else item["to"]) for m in found if lasting]
    head = [notices.plain(c).strip() for c in block["head"]]
    period = next((i for i, h in enumerate(head) if h == "Event Period"), None)
    column, kind = next(((i, m[1]) for i, h in enumerate(head) if (m := FEATURED.search(h))), (None, ""))
    if period is None or column is None:
        return []
    above = next((" ".join(notices.plain(line) for line in notices.lines(b)) for b in reversed(item["blocks"][:index]) if b["t"] != "table"), "")
    out, dates = [], None
    for row in block["rows"]:
        times = [n["at"] for n in notices.flat(row[period]) if n["t"] == "time"]
        if times:  # A cell that spans rows leaves the ones below it empty.
            version = notices.after(notices.plain(row[period])) or ""
            dates = (times[0] if len(times) > 1 else started.get(version, item["from"]), times[-1])
        named = NAMED.fullmatch(notices.plain(row[column]).strip())
        if named and dates:
            out.append(warp(item, kind, COLLAB.search(above) is not None, named, *dates))
    return out


def warp(item: dict[str, Any], kind: str, collab: bool, named: re.Match[str], start: str, end: str | None) -> Warp:
    target = "character" if kind.lower() == "character" else "cone"
    name = named["name"].strip()
    # The id is all that a hidden banner shows, so it must not be readable.
    key = hashlib.sha256(f"{target}:{name}:{named['path']}:{(end or '')[:10]}".encode()).hexdigest()[:12]
    return {
        "id": f"w-{key}", "type": f"collab{target.title()}" if collab else target, "name": name, "path": named["path"],
        "from": start, "to": end, "news": item["id"],
    }


def banners(manual: list[dict[str, Any]], source: dict[str, Any] | None, roster: dict[str, Any], story: str) -> list[dict[str, Any]]:
    found = [] if source is None else source["warps"] if "warps" in source else read(source)
    return merge(manual, found, roster, story, "https://hsr.hoyoverse.com/en-us/news")
