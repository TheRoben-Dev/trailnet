"""The game's notice board. How notices are read is in games/shared/server/notices.py.

ZZZ writes its notices as plain paragraphs, with the kind of a time in words behind it. Both are put into the form that
the shared code reads.
"""

from __future__ import annotations

import re
from datetime import datetime, timedelta
from typing import Any

import httpx
from trailnet_shared import notices

from trailnet.games import SourceError

API = "https://sg-announcement-static.hoyoverse.com/common/nap_global/announcement/api"
# The board is the same for everyone at this level. It wants some uid, and 1 belongs to nobody.
QUERY = {
    "game": "nap", "game_biz": "nap_global", "bundle_id": "nap_global", "platform": "pc", "lang": "en",
    "region": "prod_gf_eu", "level": "60", "uid": "1",
}
TIME = re.compile(r"(\d{4}/\d\d/\d\d \d\d:\d\d(?::\d\d)?)\s*[(（](server time|UTC\+8)[)）]", re.IGNORECASE)
LABEL = re.compile(r"Event (Duration|Rewards|Details)|Requirements|Availability|[^.!:]{1,60} Details")
HOURS = {"three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8}
Node = dict[str, Any]


def fetch(client: httpx.Client, _: dict[str, Any] | None) -> dict[str, Any]:
    raw = []
    for name in ("getAnnList", "getAnnContent"):
        response = client.get(f"{API}/{name}", params=QUERY)
        response.raise_for_status()
        raw.append(response.json())
    return normalize(*raw)


def normalize(listing: dict[str, Any], content: dict[str, Any]) -> dict[str, Any]:
    try:
        parts = {part: [{**a, "content": timed(a["content"])} for a in content["data"][part]] for part in ("list", "pic_list")}
    except (KeyError, TypeError) as error:
        raise SourceError(f"unexpected schema: {type(error).__name__} {error}") from error
    data = notices.normalize(listing, {**content, "data": parts})
    items = [{**i, "blocks": tidy(i["blocks"])} for i in data["items"]]
    return {**data, "items": items, "releases": releases(items)}


def timed(body: str) -> str:
    return TIME.sub(lambda m: f'&lt;t class="{"t_lc" if m[2].lower() == "server time" else "t_gl"}"&gt;{m[1]}&lt;/t&gt;', body)


def tidy(blocks: list[Node]) -> list[Node]:
    out: list[Node] = []
    for b in blocks:
        text = notices.plain(b["c"]).strip() if b["t"] == "p" else ""
        if title := re.fullmatch(r"\[(.{1,60})\]", text):
            out.append(heading(2, title[1]))
        elif LABEL.fullmatch(text):
            out.append(heading(3, text))
        elif text[:1] in ("•", "·"):
            out.append({"t": "ul", "items": [unmarked(b["c"])]})
        else:
            out.append(b)
    return [x for b, following in zip(out, [*out[1:], heading(2, "")], strict=True) for x in (
        # The rewards of an event are often only a picture.
        [b, {"t": "p", "c": [{"t": "text", "v": "Only shown as a picture in the game."}]}]
        if b["t"] == "h" and following["t"] == "h" and notices.plain(b["c"]) == "Event Rewards" else [b])]


def heading(level: int, text: str) -> Node:
    return {"t": "h", "level": level, "c": [{"t": "text", "v": text}]}


def unmarked(nodes: list[Node]) -> list[Node]:
    """The same text without the dot it starts with."""
    first, *rest = nodes
    if "c" in first:
        return [{**first, "c": unmarked(first["c"])}, *rest]
    left = first["v"].lstrip("•· ") if "v" in first else ""
    return [{**first, "v": left}, *rest] if left else unmarked(rest) if rest and not first.get("v", "").strip("•· ") else nodes


def releases(items: list[Node]) -> dict[str, str]:
    """When each version starts: the maintenance begins at a time, and "will take about five hours"."""
    out = {}
    for item in items:
        version = re.match(r"Version (\d+\.\d+) .*Update", item["title"])
        begins = None
        for line in (x for b in item["blocks"] if version for x in notices.lines(b)):
            times = [n["at"] for n in notices.flat(line) if n["t"] == "time"]
            takes = re.match(r"It will take about (\w+) hours", notices.plain(line).strip())
            if takes and begins and version:
                hours = HOURS.get(takes[1].lower()) or (int(takes[1]) if takes[1].isdigit() else 0)
                if hours:
                    out[version[1]] = (datetime.fromisoformat(begins) + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")
                break
            begins = begins or (times[0] if times else None)
    return out
