"""ZenlessData: the agent files, the Hollow manual, films, letters and papers that can be read in the game.

`normalize` keeps the texts as the game has them, by their own keys. `entries` puts them on the shelves of the Lore page, and
content/entries.yaml says what each one waits for. A text that isn't placed there is left out.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from typing import Any

import httpx

from trailnet.games import SourceError
from trailnet.lore import Part, Terms, entry, every

from . import tables

SCHEMA = 1
CARDS = "MonsterCardConfigTemplateTb"
FILES = [tables.path(CARDS), tables.TEXT]
KNOWN: dict[str, list[tables.Row]] = {CARDS: [
    {"id": 10000, "name": "OfficialName_Monster_ClaymoreGrey", "text": "CardDesc_10000", "quote": "CardQuote_10000"},
    {"id": 20011, "name": "OfficialName_Monster_Gloomaron", "text": "CardDesc_20011", "quote": "CardQuote_20011"},
]}
WANTED = re.compile(
    r"Partner_(ProfileDesc_\d+(_1)?|OutlookDesc_\d+|Name_\d+)|Item_Weapon_S_\d+_(Name|Desc)|VHSCollection_(Name|Desc)_1\d{3}"
    r"|EquipmentSuit_\d+_(name|story)|BigSceneMap(Name|Des)_\d+|AntiqueTextCollection_\d+_(Name|Content)"
    r"|MiniScape_Collectable_Collect(Name|Des)__\d+|Hacker_Data(Name|Text)\d+|MessageItem_\d+_(title|detail)"
)
Data = dict[str, Any]


def fetch(client: httpx.Client, previous: Data | None) -> Data:
    now = tables.stamps(client, FILES)
    if tables.current(previous, now, SCHEMA):
        assert previous
        return previous
    return {**normalize(tables.rows(client, CARDS), tables.get(client, tables.TEXT)), "stamps": now, "schema": SCHEMA}


def normalize(cards: list[tables.Row], text: dict[str, str]) -> Data:
    try:
        found = [{"id": c["id"], **{k: text.get(c[k]) or "" for k in ("name", "text", "quote")}} for c in tables.columns(cards, KNOWN[CARDS])]
    except (KeyError, TypeError) as error:
        raise SourceError(f"unexpected schema: {error!r}") from error
    return {"cards": [c for c in found if c["name"] and len(c["text"]) > 60], "texts": {k: v for k, v in text.items() if v and WANTED.fullmatch(k)}}


def validate(data: Data) -> None:
    agents = sum(k.startswith("Partner_ProfileDesc_") for k in data["texts"])
    if len(data["cards"]) < 80 or agents < 80 or len(data["texts"]) < 500:
        raise SourceError("far fewer texts than expected")


def tags(rules: Data) -> dict[str, dict[str, Any]]:
    """Every requirement in content/entries.yaml, for the check that they name real parts of the story."""
    return {"the card": {str(r["from"]): r["req"] for r in rules["cards"]}, "the papers": {p["title"]: p["req"] for p in rules["papers"]},
            "the word": rules["terms"]}


def entries(
    data: Data, rules: Data, characters: dict[str, Data], sets: dict[str, Data], words: dict[str, Any], open_tag: Callable[[Any], Any],
) -> list[Data]:
    texts: dict[str, str] = data["texts"]
    names = {c["name"]: c["req"] for c in characters.values() if c["req"] is not None}
    terms = Terms({k: open_tag(v) for k, v in {**names, **words, **rules["terms"]}.items()})
    out: list[Data] = []

    def add(key: str, shelf: str, title: str, about: str, parts: list[Part], req: Any, refs: tuple[str, ...] = ()) -> None:
        said = terms.req(title, about, *(f"{heading or ''} {text}" for heading, text, _ in parts))
        node = entry(key, shelf, title, about, parts, every(open_tag(req), said), refs)
        if node["blocks"]:
            out.append(node)

    for aid, a in characters.items():
        weapon = texts.get(f"Item_Weapon_S_{aid}_Name")
        parts: list[Part] = [
            ("Profile", texts.get(f"Partner_ProfileDesc_{aid}", ""), None), ("Between the lines", texts.get(f"Partner_ProfileDesc_{aid}_1", ""), None),
            ("On record", texts.get(f"Partner_OutlookDesc_{aid}", ""), None), (weapon, texts.get(f"Item_Weapon_S_{aid}_Desc", "") if weapon else "", None),
        ]
        add(f"agent/{aid}", "agents", a["name"], "", parts, a["req"], (f"char:{aid}",))

    seen: set[str] = set()
    for c in sorted(data["cards"], key=lambda c: c["id"]):
        rule = next((r for r in rules["cards"] if r["from"] <= c["id"] <= r["to"]), None)
        if rule and c["name"] not in seen:
            seen.add(c["name"])
            add(f"card/{c['id']}", "manual", c["name"], "", [(None, f"{c['text']}\n\n<align=right>{c['quote']}</align>", None)], rule["req"])

    for key, title in texts.items():
        if key.startswith("VHSCollection_Name_"):
            add(key, "films", title, "", [(None, texts.get(key.replace("_Name_", "_Desc_"), ""), None)], None)

    # One entry of liner notes for all discs that open together.
    discs: dict[str, tuple[Any, list[Part]]] = {}
    for sid, s in sets.items():
        story = texts.get(f"EquipmentSuit_{sid}_story", "")
        tag = every(s["req"], terms.req(s["name"], story))
        discs.setdefault(repr(tag), (tag, []))[1].append((s["name"], story, None))
    for name, (tag, notes) in discs.items():
        add(f"discs/{name}", "films", "Liner notes", "What is written on the sleeves of the city's drive discs.", notes, tag)

    for p in rules["papers"]:
        parts = []
        for pair in p["texts"]:
            for n in range(pair.get("from", 0), pair.get("to", 0) + 1):
                number = str(n).zfill(pair.get("digits", 1))
                heading = texts.get(pair["name"].replace("#", number)) if "name" in pair else None
                body = texts.get(pair["text"].replace("#", number), "")
                if heading:
                    heading, body = heading.strip("[]"), re.sub(r"^\[[^\]]*\]\s*", "", body)  # Some texts repeat their name.
                parts.append((heading, body, None))
        add(f"papers/{p['texts'][0]['text']}/{p['texts'][0].get('from', 0)}", p["shelf"], p["title"], p["about"], parts, p["req"])
    return out
