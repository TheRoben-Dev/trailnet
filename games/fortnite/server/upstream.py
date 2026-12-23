"""The current map and item shop from Fortnite-API.com, a community service that needs no key for either."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from trailnet.games import SourceError

SITE = "https://fortnite-api.com"
MAP, SHOP, NEWS = f"{SITE}/v1/map", f"{SITE}/v2/shop", f"{SITE}/v2/news/br"
SCHEMA = 1


def get(client: httpx.Client, url: str) -> dict[str, Any]:
    response = client.get(url)
    response.raise_for_status()
    data = response.json().get("data")
    if not isinstance(data, dict):
        raise SourceError("the answer has no data")
    return data


# --- map --------------------------------------------------------------------


def fetch_map(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    data = get(client, MAP)
    picture = data["images"]["blank"]
    head = client.head(picture)
    head.raise_for_status()
    # The address stays the same when the island changes, so the name of our copy carries the date.
    return island(data, parsedate_to_datetime(head.headers["last-modified"]).astimezone(UTC))


def island(data: dict[str, Any], changed: datetime) -> dict[str, Any]:
    """Places keep the game's own coordinates. Some landmarks share a name, so they're counted from west to east."""
    try:
        found = [{"id": place_id(p["id"]), "name": p["name"].strip(), "landmark": ".UnNamedPOI." in p["id"],
                  "x": round(p["location"]["x"]), "y": round(p["location"]["y"])}
                 for p in data["pois"] if p.get("name")]
        picture = data["images"]["blank"]
    except (KeyError, TypeError, AttributeError) as error:
        raise SourceError(f"the map has a new form: {error!r}") from error
    found.sort(key=lambda p: (p["name"], p["x"], p["y"]))
    names = [p["name"] for p in found]
    for name in {n for n in names if names.count(n) > 1}:
        for number, p in enumerate((p for p in found if p["name"] == name), 1):
            p["name"] = f"{name} {number}"
    return {"schema": SCHEMA, "picture": {"name": f"map-{changed:%Y%m%d%H%M%S}.png", "url": picture}, "places": found}


def place_id(raw: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", raw.lower().removeprefix("athena.location.")).strip("-")


def validate_map(value: dict[str, Any]) -> None:
    ids = [p["id"] for p in value["places"]]
    if sum(not p["landmark"] for p in value["places"]) < 5 or len(ids) != len(set(ids)):
        raise SourceError(f"only {len(ids)} places, or two with the same id")
    if not value["picture"]["url"].startswith(f"{SITE}/"):
        raise SourceError("the map's picture is somewhere else")


# --- shop -------------------------------------------------------------------

PARTS = ("brItems", "cars", "instruments", "legoKits", "beans")


def fetch_shop(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    return shop(get(client, SHOP))


def shop(data: dict[str, Any]) -> dict[str, Any]:
    """One offer per item. The same song or outfit can be in two sections, and then the more prominent one counts."""
    out: dict[str, dict[str, Any]] = {}
    unread = 0
    try:
        entries = sorted(data["entries"], key=lambda e: (-((e.get("layout") or {}).get("rank") or -1), e["sortPriority"] * -1))
        date = datetime.fromisoformat(data["date"]).astimezone(UTC)
    except (KeyError, TypeError, ValueError) as error:
        raise SourceError(f"the shop has a new form: {error!r}") from error
    for entry in entries:
        try:
            one = offer(entry)
        except (KeyError, TypeError, IndexError, ValueError):
            unread += 1
            continue
        if one:
            out.setdefault(one["item"], one)
    if unread > len(entries) / 10:
        raise SourceError(f"{unread} of {len(entries)} offers have a new form")
    return {"schema": SCHEMA, "date": f"{date:%Y-%m-%dT%H:%M:%SZ}", "offers": list(out.values())}


def offer(entry: dict[str, Any]) -> dict[str, Any] | None:
    parts = [p for kind in PARTS for p in entry.get(kind) or []]
    tracks, bundle = entry.get("tracks") or [], entry.get("bundle")
    names = [p["name"] for p in parts] + [t["title"] for t in tracks]
    if not names:
        return None
    image = None
    if bundle:
        item, name, kind = f"bundle-{(entry.get('newDisplayAsset') or {}).get('id') or bundle['name']}", bundle["name"], "Bundle"
        image, holds = bundle.get("image"), [n for n in dict.fromkeys(names)]
    elif parts:
        first = parts[0]
        item, name, kind, holds = first["id"], first["name"], first["type"]["displayValue"], [n for n in dict.fromkeys(names[1:]) if n != first["name"]]
        if first in (entry.get("cars") or []):
            kind = f"Car {kind.lower()}"
        images = first.get("images") or {}
        image = next((images[k] for k in ("icon", "large", "smallIcon", "small") if images.get(k)), None)
    else:
        item, name, kind, holds = tracks[0]["id"], f"{tracks[0]['title']}, {tracks[0]['artist']}", "Jam Track", names[1:]
    item = re.sub(r"[^a-z0-9_-]+", "-", item.lower())[:100]
    price, regular = int(entry["finalPrice"]), int(entry["regularPrice"])
    return {
        "item": item, "name": name.strip(), "kind": kind, "section": ((entry.get("layout") or {}).get("name") or "More").strip(),
        "price": price, "was": regular if regular > price else None, "until": entry.get("outDate"),
        "image": image if isinstance(image, str) and image.startswith(f"{SITE}/images/") else None, "holds": holds,
    }


def validate_shop(value: dict[str, Any]) -> None:
    if len(value["offers"]) < 10:
        raise SourceError(f"only {len(value['offers'])} offers")


# --- news -------------------------------------------------------------------

# TrailNet never urges anyone to spend.
SALE = re.compile(r"V-Bucks|Item Shop|\bCrew\b|Battle Pass|\bBundle|purchase|\bbuy\b", re.IGNORECASE)


def fetch_news(client: httpx.Client, previous: dict[str, Any] | None) -> dict[str, Any]:
    return news(get(client, NEWS))


def news(data: dict[str, Any]) -> dict[str, Any]:
    """What the game itself says is new, the most important first. The whole list has one date."""
    try:
        at = datetime.fromisoformat(data["date"]).astimezone(UTC)
        listed = sorted((m for m in data["motds"] or [] if not m.get("hidden")), key=lambda m: -m["sortingPriority"])
        items = [{"title": " ".join(m["title"].split()), "text": " ".join(m["body"].split())} for m in listed]
    except (KeyError, TypeError, ValueError, AttributeError) as error:
        raise SourceError(f"the news has a new form: {error!r}") from error
    return {"schema": SCHEMA, "date": f"{at:%Y-%m-%dT%H:%M:%SZ}", "items": [i for i in items if not SALE.search(f"{i['title']} {i['text']}")]}


def validate_news(value: dict[str, Any]) -> None:
    if not all(i["title"] for i in value["items"]):
        raise SourceError("news without a title")
