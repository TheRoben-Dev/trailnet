"""The game's own texts, as GTA Wiki has them written out: the news, what people post, a letter and a holy book.
The server keeps them for its players, and this repository never does."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError
from trailnet.lore import Terms, entry

SCHEMA = 2
API = "https://gta.wiki/api.php"
PAGE = "https://gta.wiki/w/Weazel_News"
RADIO = "Weazel News/Transcripts/GTA V"
LETTER = "Letter Scraps"
TRACT = "Epsilon Tract/The Complete Tract"
PEOPLE = ("Michael De Santa", "Franklin Clinton", "Jimmy De Santa", "Tracey De Santa", "Lamar Davis",
          "Denise Clinton", "Devin Weston", "Beverly Felton", "Dom Beasley")
Data = dict[str, Any]


def ask(client: httpx.Client, **more: str) -> Data:
    response = client.get(API, params={"action": "query", "format": "json", "formatversion": "2", **more})
    response.raise_for_status()
    try:
        found: Data = response.json()["query"]
    except (KeyError, TypeError, ValueError) as error:
        raise SourceError(f"the wiki answered in a new form: {error!r}") from error
    return found


def pages(client: httpx.Client, titles: list[str], props: str) -> dict[str, Data]:
    """The newest version of each page. The wiki gives fifty at once, and stops earlier when they're long."""
    out: dict[str, Data] = {}
    for start in range(0, len(titles), 10):
        found = ask(client, prop="revisions", rvprop=props, rvslots="main", titles="|".join(titles[start:start + 10]))
        out |= {p["title"]: p["revisions"][0] for p in found.get("pages", []) if p.get("revisions")}
    return out


def fetch(client: httpx.Client, previous: Data | None) -> Data:
    listed = ask(client, list="allpages", apprefix="Weazel News/", aplimit="200").get("allpages", [])
    articles = [p["title"] for p in listed if not p["title"].startswith("Weazel News/Transcripts")]
    wanted = [RADIO, LETTER, TRACT, *(f"Lifeinvader/{p}" for p in PEOPLE), *articles]
    versions = {title: p["revid"] for title, p in pages(client, wanted, "ids").items()}
    if previous and previous.get("schema") == SCHEMA and previous["versions"] == versions:
        return previous
    try:
        text = {title: p["slots"]["main"]["content"] for title, p in pages(client, wanted, "ids|content").items()}
        return {
            "schema": SCHEMA, "versions": versions, "radio": radio(text[RADIO]), "letter": letter(text[LETTER]), "tract": tract(text[TRACT]),
            "articles": [a for title in articles if title in text and (a := article(text[title]))],
            "posts": {p: posts(text[f"Lifeinvader/{p}"]) for p in PEOPLE if f"Lifeinvader/{p}" in text},
        }
    except (KeyError, TypeError) as error:
        raise SourceError(f"the texts have a new form: {error!r}") from error


def validate(data: Data) -> None:
    counts = {"radio": (len(data["radio"]), 95), "articles": (len(data["articles"]), 25), "tract": (len(data["tract"]), 20),
              "letter": (len(data["letter"]), 1500), "posts": (sum(len(p) for p in data["posts"].values()), 250)}
    for name, (count, least) in counts.items():
        if count < least:
            raise SourceError(f"{name}: only {count}, instead of at least {least}")


def plain(text: str) -> str:
    """Without the wiki's markup, and with an empty line between two paragraphs."""
    text = re.sub(r"<ref[^>]*/>|<ref.*?</ref>|<!--.*?-->", "", text, flags=re.DOTALL)
    text = re.sub(r"<br\s*/?>", "\n", text)
    text = re.sub(r"\[\[(?:File|Category|[a-z]{2,3}):[^\]]*\]\]", "", text)
    text = re.sub(r"\[\[(?:[^|\]]*\|)?([^\]]*)\]\]", r"\1", text)
    text = re.sub(r"\{\{[^{}]*\}\}|</?[A-Za-z][^<>]*>|'{2,}", "", text)
    return re.sub(r"\s*\n\s*", "\n\n", text).strip()


def radio(page: str) -> dict[str, str]:
    """Each bulletin by its number. The first line of one is only its headlines, which come back below it."""
    pieces = re.split(r"\[\[File:WeazelNews-GTAV-Radio(\d+)\.ogg[^\]]*\]\]", page)
    out = {}
    for number, text in zip(pieces[1::2], pieces[2::2], strict=True):
        lines = [plain(line[1:]) for line in text.split("\n") if line.startswith("*")]
        if len(lines) > 1:
            out[number] = "\n\n".join(lines[1:])
    return out


def article(page: str) -> Data | None:
    """A story from the game's web, and the mission that puts it there."""
    box = {k: v for k, v in re.findall(r"(?m)^\|(headline|reporter|newsquote)\s*=\s*(.*?)\s*$", page)}
    after = re.search(r"after completing (?:the )?(?:mission )?\[\[([^|\]]+)", page)
    if "headline" not in box or "newsquote" not in box:
        return None
    return {
        "title": plain(box["headline"]).replace("[sic]", "").rstrip("."), "by": plain(box.get("reporter", "")), "text": plain(box["newsquote"]),
        "after": re.sub(r" \(.*\)$", "", after[1]) if after else None,
    }


def letter(page: str) -> str:
    part = re.search(r"==\s*Complete Letter\s*==(.*?)(?=\n==[^=]|\Z)", page, re.DOTALL)
    return plain(part[1]) if part else ""


def tract(page: str) -> list[tuple[str, str]]:
    pieces = re.split(r"(?m)^==+\s*(.*?)\s*==+\s*$", page)
    return [(plain(head), plain(text)) for head, text in zip(pieces[1::2], pieces[2::2], strict=True) if plain(text)]


def posts(page: str) -> list[tuple[str, str]]:
    """Who wrote what, the oldest first."""
    found = re.findall(r"\[\[Lifeinvader/[^|\]]*\|(.*?)\]\]\s*(?:<br\s*/?>\s*)?Posted an update.*?Black>(.*?)</span>", page, re.DOTALL)
    out = [(plain(who), plain(text)) for who, text in found]
    return [p for p in reversed(out) if p[1]]


def entries(data: Data, rules: Data, missions: dict[str, str], terms: Terms) -> list[Data]:
    """The Lore page. content/entries.yaml says what stands where, and what each text waits for."""
    if not data:
        return []
    out = []
    for rule in rules["radio"]:
        there = [(data["radio"][str(b["n"])], b.get("req")) for b in rule["bulletins"] if str(b["n"]) in data["radio"]]
        if there:
            parts: list[tuple[str | None, str, Any]] = [(f"Bulletin {n}", text, req) for n, (text, req) in enumerate(there, 1)]
            out.append(entry(rule["id"], "radio", rule["title"], rule["about"], parts, rule.get("req")))
    order = list(missions)
    # A story whose mission isn't known could give anything away, so it stays out.
    for a in sorted((a for a in data["articles"] if a["after"] in missions), key=lambda a: order.index(a["after"])):
        out.append(entry(f"article/{a['title']}", "web", a["title"], a["by"] or "Weazel News", [(None, a["text"], terms.req(a["text"]))], missions[a["after"]]))
    for rule in rules["people"]:
        written = data["posts"].get(rule["name"], [])
        if written:
            text = "\n\n".join(f"<b>{who}</b>\n{said}" for who, said in written)
            out.append(entry(f"posts/{rule['name']}", "wall", rule["name"], rule["about"], [(None, text, None)], rules["wall"]))
    one = rules["letter"]
    if data["letter"]:
        out.append(entry("letter", "mystery", one["title"], one["about"], [(None, data["letter"], None)], one["req"]))
    one = rules["tract"]
    if data["tract"]:
        out.append(entry("tract", "mystery", one["title"], one["about"], [(head, text, None) for head, text in data["tract"]], one["req"]))
    return out
