"""The Elder Scrolls Wiki on Fandom, whose texts are under CC BY-SA. It keeps lists as templates, which this reads."""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

import httpx

from trailnet.games import SourceError

API = "https://elderscrolls.fandom.com/api.php"
SITE = "https://elderscrolls.fandom.com/wiki"
LICENSE = "CC BY-SA 3.0, names and texts by Bethesda Softworks"
Data = dict[str, Any]


def ask(client: httpx.Client, **params: str) -> Iterator[Data]:
    """Every page of an answer."""
    more: dict[str, str] = {}
    for _ in range(100):
        response = client.get(API, params={"action": "query", "format": "json", "formatversion": "2", **params, **more})
        response.raise_for_status()
        try:
            answer = response.json()
            yield answer["query"]
        except (KeyError, TypeError, ValueError) as error:
            raise SourceError(f"the wiki answered in a new form: {error!r}") from error
        more = answer.get("continue") or {}
        if not more:
            return
    raise SourceError("the wiki's answer never ends")


def texts(client: httpx.Client, **which: str) -> dict[str, str]:
    """The source text of each page, by title."""
    out: dict[str, str] = {}
    for query in ask(client, prop="revisions", rvprop="content", rvslots="main", **which):
        for page in query.get("pages", []):
            if page.get("revisions"):
                out[page["title"]] = page["revisions"][0]["slots"]["main"]["content"]
    return out


def category(client: httpx.Client, name: str) -> dict[str, str]:
    return texts(client, generator="categorymembers", gcmtitle=f"Category:{name}", gcmnamespace="0", gcmlimit="50")


def field(text: str, name: str) -> str:
    """One value of a template that has each on a line of its own."""
    found = re.search(rf"^\|\s*{re.escape(name)}\s*=[ \t]*(.*)$", text, re.MULTILINE)
    return found[1].strip() if found else ""


def plain(text: str) -> str:
    """A line without the wiki's markup."""
    text = re.sub(r"<!--.*?-->|<ref.*?</ref>|\{\{[^{}]*\}\}|<[^>]*>|'{2,}", "", text, flags=re.DOTALL)
    return " ".join(re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text).split())


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower().replace("'", "")).strip("-")
