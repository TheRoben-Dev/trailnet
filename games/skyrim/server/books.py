"""The game's books, as the wiki has them written out. The server keeps their texts, and this repository never does."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError
from trailnet.lore import Terms, entry

from .wiki import SITE, ask, texts

SCHEMA = 1
Data = dict[str, Any]
BOOKS = {"generator": "categorymembers", "gcmtitle": "Category:Skyrim: Books", "gcmnamespace": "0", "gcmlimit": "50"}
PAGE = f"{SITE}/Category:Skyrim:_Books"


def fetch(client: httpx.Client, previous: Data | None) -> Data:
    """Asks for the texts only if a page has changed since the last time."""
    pages = [p for query in ask(client, prop="revisions", rvprop="ids", **BOOKS) for p in query.get("pages", []) if p.get("revisions")]
    versions = {p["title"]: p["revisions"][0]["revid"] for p in pages}
    if previous and previous.get("schema") == SCHEMA and previous["versions"] == versions:
        return previous
    found = {title: contents(page) for title, page in texts(client, **BOOKS).items()}
    return {"schema": SCHEMA, "versions": versions, "books": {title: text for title, text in found.items() if text}}


def validate(data: Data) -> None:
    if len(data["books"]) < 500:
        raise SourceError(f"only {len(data['books'])} books have a text")


def contents(page: str) -> str:
    """What the book says, from its own part of the page, with bold and italic as the Lore page knows them."""
    found = re.search(r"(?ms)^==\s*Contents?\s*==\s*$(.*?)(?=^==[^=]|\Z)", page)
    return marked(found[1]) if found else ""


def marked(text: str) -> str:
    text = re.sub(r"(?s)<!--.*?-->|<ref[^>]*/>|<ref.*?</ref>|<gallery.*?</gallery>|^\{\|.*?^\|\}", "", text, flags=re.MULTILINE)
    # What the book gets wrong, or writes in its own alphabet, is in a template, and the reader needs the words.
    text = re.sub(r"\{\{(?:sic|DragonScript|DaedricScript)\|([^{}|]*)[^{}]*\}\}", r"\1", text, flags=re.IGNORECASE)
    while "{{" in text and (less := re.sub(r"\{\{[^{}]*\}\}", "", text)) != text:
        text = less
    text = re.sub(r"\[\[(?:File|Image|Category):(?:[^\[\]]|\[\[[^\]]*\]\])*\]\]", "", text)
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"\[\[(?:[^|\[\]]*\|)?|\]\]", "", text)  # a link that somebody forgot to close
    text = re.sub(r"\[https?://\S+ ([^\]]*)\]", r"\1", text)
    text = re.sub(r"(?s)<poem[^>]*>(.*?)</poem>", lambda m: "\n\n" + re.sub(r"(?<!\n)\n(?!\n)", "<br>", m[1].strip()) + "\n\n", text)
    text = re.sub(r"(?m)^=+\s*(.*?)\s*=+\s*$", r"\n\n'''\1'''\n\n", text)
    text = re.sub(r"(?m)^[*#]+\s*", "\n\n• ", text)
    text = re.sub(r"(?m)^[:;]+\s*|-{4,}", "\n\n", text)
    # What the wiki's writers add about their own pages.
    text = re.sub(r"(?m)^\(Next: [^)]*\)\s*$|^''Note: This book is double-spaced.*$", "", text)
    # The wiki joins lines, unless there's an empty one between them.
    text = "\n\n".join(" ".join(p.split()) for p in re.split(r"\n\s*\n", text))
    text = re.sub(r"\s*<br\s*/?>\s*", "\n", text)
    text = re.sub(r"'''(.+?)'''", r"<b>\1</b>", text)
    text = re.sub(r"''(.+?)''", r"<i>\1</i>", text)
    text = re.sub(r"</?(?!/?[bi]>)[A-Za-z][^<>]*>|<\?>|'{2,}|__[A-Z]+__", "", text)
    return re.sub(r"\n{3,}", "\n\n", text.replace("&nbsp;", " ")).strip()


def entries(books: dict[str, str], shelves: dict[str, list[Data]], terms: Terms) -> list[Data]:
    """The Lore page. content/entries.yaml says which books, in what order, and what some wait for."""
    out = []
    for shelf, rules in shelves.items():
        for rule in rules:
            pages = rule["pages"]
            headings = rule.get("parts", [None] * len(pages))
            parts = [(heading, books[page], terms.req(books[page])) for heading, page in zip(headings, pages, strict=True) if page in books]
            if parts:
                out.append(entry(pages[0], shelf, rule["title"], rule["about"], parts, rule.get("req")))
    return out
