"""The files the web half reads."""

from __future__ import annotations

import logging
from collections.abc import Callable
from datetime import datetime
from typing import Any

from trailnet.games import Player, Reminder

log = logging.getLogger("trailnet.fortnite")


def build(sources: dict[str, dict[str, Any]], load: Callable[[str], Any]) -> dict[str, Any]:
    season, checklist = load("season"), load("checklist")
    island, shop = sources.get("map"), sources.get("shop") or {"date": None, "offers": []}
    news = sources.get("news") or {"date": None, "items": []}
    return {
        "map": {"picture": island["picture"]["name"] if island else None, "places": placed(island["places"], season["map"]) if island else []},
        "shop": {"date": shop["date"], "offers": [{**o, "image": picture(o)} for o in shop["offers"]]},
        "news": {k: news[k] for k in ("date", "items")},
        "season": {k: season[k] for k in ("id", "name", "version", "island", "ends", "source")},
        "checklist": checklist, "achievements": load("achievements"),
        "progress": {"points": [], "chapters": []},
    }


def placed(places: list[dict[str, Any]], scale: dict[str, float]) -> list[dict[str, Any]]:
    """From the game's coordinates to percent of the picture. A place beside the picture means that a new island has another scale."""
    def percent(p: dict[str, Any], way: str) -> float:
        return round(50 + float(p[way] - scale[way]) / scale["size"] * 100, 2)

    out = [{**p, "x": percent(p, "x"), "y": percent(p, "y")} for p in places]
    inside = [p for p in out if 0 <= p["x"] <= 100 and 0 <= p["y"] <= 100]
    if len(inside) < len(out):
        log.warning("%d places are beside the map, so its scale in season.yaml may be out of date", len(out) - len(inside))
    return inside


def picture(offer: dict[str, Any]) -> str | None:
    return f"shop/{offer['item']}.png" if offer["image"] else None


def assets(sources: dict[str, Any]) -> dict[str, str]:
    island, shop = sources.get("map"), sources.get("shop")
    out = {island["picture"]["name"]: island["picture"]["url"]} if island else {}
    return {**out, **{name: o["image"] for o in (shop or {}).get("offers", []) if (name := picture(o))}}


def reminders(files: dict[str, Any], player: Player) -> list[Reminder]:
    """Something on the wishlist is in the shop, and this is how long."""
    return [
        Reminder(f"shop/{o['item']}", "shop", o["name"], "leaves the shop", datetime.fromisoformat(o["until"]), "/fortnite/shop")
        for o in files["shop"]["offers"] if o["until"] and f"wish/{o['item']}" in player.facts
    ]
