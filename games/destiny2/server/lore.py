"""The game's own texts on the Lore page: its books, and the stories behind Exotics. content/entries.yaml says what each waits for."""

from __future__ import annotations

import re
from typing import Any

from trailnet.lore import Part, Terms, entry, every

Data = dict[str, Any]
WEAPONS = {"kinetic", "energy", "power"}


def entries(lore: Data, shelves: Data, exotics: list[Data], terms: Terms, gates: Data) -> list[Data]:
    texts, books, out = lore.get("texts", {}), {b["id"]: b for b in lore.get("books", [])}, []
    for shelf, listed in shelves.items():
        for rule in listed:
            pages = ordered([texts[p] for p in books.get(rule["id"], {}).get("pages", []) if p in texts])
            parts: list[Part] = [(title, body(sub, text), terms.req(title, sub, text)) for title, sub, text in pages]
            if parts:
                out.append(entry(f"book/{rule['id']}", shelf, books[rule["id"]]["name"].rstrip("."), rule["about"], parts, gates[rule["gate"]]))
    for item in sorted(exotics, key=lambda e: e["name"].removeprefix("The ")):
        found = texts.get(str(item["lore"]))
        # One we can't date could give anything away.
        if found and item["since"]:
            _, sub, text = found
            weapon = item["group"] in WEAPONS
            req = every(item["gate"], terms.req(sub, text))
            out.append(entry(f"exotic/{item['id']}", "arms" if weapon else "armor", item["name"], item["kind"], [(None, body(sub, text), None)], req,
                             [f"exotic:{item['id']}"]))
    return out


def body(sub: str, text: str) -> str:
    """Many texts open with a line that somebody said. The game marks a pause with a row of dashes."""
    text = re.sub(r"(?m)^[ \t]*[—–_-]{3,}[ \t]*$", "", text.replace("\r", ""))
    return f"<i>{sub}</i>\n\n{text}" if sub and sub not in text else text


def ordered(pages: list[list[str]]) -> list[list[str]]:
    """The game lists some books out of order, but numbers their pages."""
    numbers = [re.match(r"Entry (\d+):", p[0]) for p in pages]
    return [p for _, p in sorted(zip((int(n[1]) for n in numbers if n), pages, strict=True), key=lambda x: x[0])] if pages and all(numbers) else pages
