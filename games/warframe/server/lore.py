"""The game's own texts on the Lore page. content/entries.yaml says which, in what order, and what each waits for."""

from __future__ import annotations

import re
from fnmatch import fnmatchcase
from typing import Any

from trailnet.lore import Part, Terms, entry, every

Data = dict[str, Any]


def entries(codex: Data, rules: Data, items: list[Data], terms: Terms) -> list[Data]:
    fragments, out = codex.get("lore", []), []
    for rule in rules["fragments"]:
        parts: list[Part] = []
        for wanted in rule["parts"]:
            for f in sorted((f for f in fragments if matches(f, wanted)), key=lambda f: order(f, rule["use"])):
                heading = heading_of(f["name"]) if rule.get("headings", True) else None
                parts.append((heading, tidy(f[rule["use"]]), every(rule.get("gates", {}).get(f["key"]), terms.req(f["name"], f[rule["use"]]))))
        if any(text for _, text, _ in parts):
            out.append(entry(f"lore/{rule['id']}", rule["shelf"], rule["title"], rule["about"], parts, rule.get("req")))
    names = {i["name"]: i["id"] for i in items}
    for frame in rules["frames"]:
        text = codex.get("frames", {}).get(names.get(frame["name"], ""), "")
        if text:
            part: Part = (None, tidy(text), terms.req(text))
            out.append(entry(f"frame/{frame['name']}", "frames", frame.get("title", frame["name"]), "From the Codex.", [part], frame["req"]))
    return out


def matches(fragment: Data, wanted: str) -> bool:
    return fnmatchcase(f"{fragment['from']}/{fragment['key']}" if "/" in wanted else fragment["key"], wanted)


def order(fragment: Data, use: str) -> tuple[int, str]:
    """Some parts say their own number, like [12]. The others follow the letters at the end of their names."""
    number = re.match(r"\s*\[(\d+)\]", fragment[use])
    return (int(number[1]) if number else 0, fragment["key"])


def heading_of(name: str) -> str:
    return re.sub(r"^.* - ", "", name)


def tidy(text: str) -> str:
    """Numbers at the start are for the player who collects them, and ^ stands where the game writes a comma."""
    return re.sub(r"^\s*\[\d+\]\s*", "", text).replace("^", ",").replace("\r", "").strip()
