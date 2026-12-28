"""Banners from notices, and those entered by hand. How to read them from a notice is up to each game."""

from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

Warp = dict[str, Any]
SAME = timedelta(days=45)  # No one returns this soon, so it's the same banner with new dates.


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


def merge(manual: list[dict[str, Any]], found: list[Warp], roster: dict[str, Any], story: str, url: str) -> list[dict[str, Any]]:
    """The notices first, then what was entered by hand and isn't in them. An entry from the server's own file always wins."""
    label = {"label": "the game's own notice", "url": url}
    out = []
    left = list(manual)
    for w in found:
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
