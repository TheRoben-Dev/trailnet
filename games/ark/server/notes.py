"""The game's explorer notes, as the ARK wiki has them written out. The server keeps their texts, and this repository never does."""

from __future__ import annotations

import re
from collections.abc import Iterator
from typing import Any

import httpx

from trailnet.games import SourceError
from trailnet.lore import Terms, entry

SCHEMA = 1
API = "https://ark.wiki.gg/api.php"
PAGE = "https://ark.wiki.gg/wiki/Explorer_Notes"
WRITERS = (
    "Helena Walker", "Sir Edmund Rockwell", "Mei-Yin Li", "Gaius Marcellus Nerva", "John Dahkeya", "Raia", "Diana Altaras", "Santiago", "The One Who Waits",
    "???", "Rusty Stafford", "Emilia Müller", "Boris", "Trent", "Imamu", "Skye", "HLN-A", "Bob", "Darius Anthom",
)
Data = dict[str, Any]


def ask(client: httpx.Client, props: str) -> dict[str, Data]:
    """The newest version of every writer's page."""
    response = client.get(API, params={
        "action": "query", "prop": "revisions", "rvprop": props, "rvslots": "main", "format": "json", "formatversion": "2",
        "titles": "|".join(f"Explorer Notes/{w}" for w in WRITERS),
    })
    response.raise_for_status()
    try:
        return {p["title"].partition("/")[2]: p["revisions"][0] for p in response.json()["query"]["pages"] if p.get("revisions")}
    except (KeyError, IndexError, TypeError, ValueError) as error:
        raise SourceError(f"the wiki answered in a new form: {error!r}") from error


def fetch(client: httpx.Client, previous: Data | None) -> Data:
    if previous and previous.get("schema") == SCHEMA and previous["versions"] == {w: p["revid"] for w, p in ask(client, "ids").items()}:
        return previous
    pages = ask(client, "ids|content")
    try:
        return {"schema": SCHEMA, "versions": {w: p["revid"] for w, p in pages.items()},
                "notes": {w: written(p["slots"]["main"]["content"]) for w, p in pages.items()}}
    except (KeyError, TypeError) as error:
        raise SourceError(f"the notes have a new form: {error!r}") from error


def validate(data: Data) -> None:
    count = sum(len(notes) for parts in data["notes"].values() for notes in parts.values())
    if len(data["notes"]) < len(WRITERS) or count < 800:
        raise SourceError(f"only {count} explorer notes by {len(data['notes'])} writers")


def written(page: str) -> dict[str, list[str]]:
    """The notes under each heading of a page, in order, and in English where the writer used another language."""
    out: dict[str, list[str]] = {}
    pieces = re.split(r"(?m)^==+ *(.*?) *==+ *$", page)
    for heading, text in zip(pieces[1::2], pieces[2::2], strict=True):
        found = [plain(n.get("translation") or n.get("text") or n.get("transcript") or "") for n in templates(text)]
        if found:
            out[heading] = found
    return out


def templates(text: str) -> Iterator[dict[str, str]]:
    """What each {{Explorer Note | name = value | ...}} says. Values can hold templates and links with bars of their own."""
    for start in re.finditer(r"\{\{Explorer Note\s*(?=\|)", text):
        depth, last, values = 1, start.end() + 1, []
        for mark in re.compile(r"\{\{|\[\[|\}\}|\]\]|\|").finditer(text, start.end() + 1):
            if mark[0] in ("{{", "[["):
                depth += 1
                continue
            if mark[0] != "|":
                depth -= 1
            if depth == 0 or (mark[0] == "|" and depth == 1):
                values.append(text[last:mark.start()])
                last = mark.end()
            if depth == 0:
                break
        yield {name.strip(): value.strip() for name, _, value in (v.partition("=") for v in values)}


def plain(text: str) -> str:
    """Without the wiki's markup, and with an empty line between two paragraphs."""
    # Raia's tablets say which side of the stone each part is on.
    text = re.sub(r"<small>\s*\[[^\]]*Pane\]\s*</small>\s*", "\n\n", text)
    text = re.sub(r"<br\s*/?>", "\n", text)
    text = re.sub(r"\{\{[^{}]*\}\}|</?(?:nowiki|small)>|'{2,}", "", text)
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)
    return re.sub(r"\s*\n\s*", "\n\n", text).strip()


def entries(notes: dict[str, dict[str, list[str]]], rules: list[Data], terms: Terms) -> list[Data]:
    """The Lore page. content/entries.yaml says which notes, in what order, and what each set waits for."""
    out = []
    for rule in rules:
        listed = notes.get(rule["page"], {}).get(rule["part"], [])[rule["from"] - 1:rule.get("to")]
        parts = [(rule["heading"].format(n) if "heading" in rule else None, text, terms.req(text)) for n, text in enumerate(listed, rule["from"]) if text]
        if parts:
            out.append(entry(rule["id"], rule["shelf"], rule["title"], rule["about"], parts, rule.get("req")))
    return out
