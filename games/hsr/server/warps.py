"""Banner dates, read from the notice board's warp notices.

Event warps have a table with the period and the featured 5★. Long-running collaboration warps are only described
in a sentence and have no end. Everything else about a warp, such as its rates, comes from content/rates.yaml.
"""

from __future__ import annotations

import hashlib
import logging
import re
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx

from . import news

log = logging.getLogger("trailnet.sync")
Warp = dict[str, Any]

TITLE = re.compile(r"Event Warp|Collaboration Warp")
FEATURED = re.compile(r"5-Star (Character|Light Cone)s?$", re.I)
NAMED = re.compile(r"[\"“]?(?P<name>[^\"“”]+?)[\"”]? \((?P<path>[^:()]+)(?::[^()]*)?\)[\"”]?")
COLLAB = re.compile(r"(Character|Light Cone) Collaboration Warp|Collaboration (Character|Light Cone) Warp", re.I)
SENTENCE = re.compile(rf"drop rates? of the limited 5-star collaboration (character|light cone) {NAMED.pattern} will be boosted", re.I)
LASTING = 365  # The board gives notices without an end one that is years away.
SAME = timedelta(days=45)  # No one returns this soon, so it's the same banner with new dates.


def fetch(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    data = news.fetch(client, previous)
    return {**data, "warps": remember(read(data), previous, {i["id"] for i in data["items"]}, datetime.now(UTC))}


def read(source: dict[str, Any]) -> list[Warp]:
    """Every featured 5★ on the board now, with names as the notice writes them."""
    started = news.releases(source)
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
    lasting = news.days(item["from"], item["to"]) >= LASTING
    if block["t"] != "table":
        found = [m for line in news.lines(block) for m in SENTENCE.finditer(re.sub(r"\s+", " ", news.plain(line)))]
        # An event warp says the same above its table, but there the table has the dates.
        return [warp(item, m[1], True, m, item["from"], None if lasting else item["to"]) for m in found if lasting]
    head = [news.plain(c).strip() for c in block["head"]]
    period = next((i for i, h in enumerate(head) if h == "Event Period"), None)
    column, kind = next(((i, m[1]) for i, h in enumerate(head) if (m := FEATURED.search(h))), (None, ""))
    if period is None or column is None:
        return []
    above = next((" ".join(news.plain(line) for line in news.lines(b)) for b in reversed(item["blocks"][:index]) if b["t"] != "table"), "")
    out, dates = [], None
    for row in block["rows"]:
        times = [n["at"] for n in news.flat(row[period]) if n["t"] == "time"]
        if times:  # A cell that spans rows leaves the ones below it empty.
            version = news.after(news.plain(row[period])) or ""
            dates = (times[0] if len(times) > 1 else started.get(version, item["from"]), times[-1])
        named = NAMED.fullmatch(news.plain(row[column]).strip())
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


def moment(stamp: str) -> datetime:
    return datetime.fromisoformat(stamp)


def same(a: Warp, b: Warp) -> bool:
    return bool(a["type"].lower().endswith("cone") == b["type"].lower().endswith("cone")
                and abs(moment(a["from"]) - moment(b["from"])) < SAME)


def remember(found: list[Warp], previous: dict[str, Any] | None, board: set[str], now: datetime) -> list[Warp]:
    """Keeps ids when dates move, and warps that outlast their notice: phase one's notice goes when phase two starts."""
    old = (previous or {}).get("warps", [])
    out = []
    for w in found:
        before = next((o for o in old if o["name"] == w["name"] and o["path"] == w["path"] and same(o, w)), None)
        out.append({**w, "id": before["id"]} if before else w)
    ids = {w["id"] for w in out}
    kept = [o for o in old if o["id"] not in ids and o["news"] not in board and o["to"] and moment(o["to"]) > now]
    return out + kept


def banners(manual: list[dict[str, Any]], source: dict[str, Any] | None, roster: dict[str, Any], story: str) -> list[dict[str, Any]]:
    """The notices first, then what was entered by hand and isn't in them. An entry from the server's own file always wins."""
    label = {"label": "the game's own notice", "url": "https://hsr.hoyoverse.com/en-us/news"}
    out = []
    left = list(manual)
    for w in ([] if source is None else source["warps"] if "warps" in source else read(source)):
        table = "cones" if w["type"].lower().endswith("cone") else "characters"
        key = find(roster[table], w["name"], w["path"])
        entry = {k: w[k] for k in ("id", "type", "from", "to", "news")} | {"source": label}
        entry |= {table: [key]} if key else {"name": w["name"], "req": story}  # Newer than our data.
        by_hand = next((b for b in left if key and key in b.get(table, []) and same(b, w)), None)
        if by_hand and by_hand.get("local"):
            continue
        if by_hand:
            left.remove(by_hand)
            entry["id"] = by_hand["id"]
        out.append(entry)
    return sorted(out + left, key=lambda b: (b["to"] is None, moment(b["from"])))


def find(table: dict[str, Any], name: str, path: str) -> str | None:
    """Some characters have a second form that our data calls "Name • Path"."""
    wanted = (name.lower(), f"{name} • {path}".lower())
    hits = [k for k, e in table.items() if not e.get("twin") and e["path"] == path and e["name"].lower() in wanted]
    return hits[0] if len(hits) == 1 else None
