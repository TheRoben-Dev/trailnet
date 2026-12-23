"""Finds names in guides and stories that would give away the story, and links that lead nowhere.

    cd server && python ../testing/guide_names.py ../.state/data

A name written as plain text is shown to everyone who can open the guide. A reference ({{char:1308}}, [words](set:117))
hides itself. This compares the words of every guide with the names in the synced data, so run `trailnet.cli sync` first.
A guide's requirement covers everything that must be finished before it.
"""

import json
import re
import sys
from pathlib import Path

from trailnet.guides import compile_guides
from trailnet.lore import compile_lore

ROOT = Path(__file__).parent.parent
KINDS = {"char": "characters", "set": "sets", "cone": "cones"}


def points_in(node: object) -> set[str]:
    """Every point named in a requirement. A choice between points counts as none of them."""
    if isinstance(node, str):
        return {node}
    if isinstance(node, list):
        return set().union(*map(points_in, node))
    return points_in(node.get("all", [])) if isinstance(node, dict) else set()


def reached(points: set[str], before: dict[str, list[str]]) -> set[str]:
    """The points themselves, and everything the player must have finished before them."""
    done: set[str] = set()
    todo = list(points)
    while todo:
        point = todo.pop()
        if point not in done:
            done.add(point)
            todo += before.get(point, [])
    return done


def check(game: str, content: Path, folder: Path) -> list[str]:
    roster = json.loads((folder / "roster.json").read_text("utf-8"))
    before = {p["id"]: p["requires"] for p in json.loads((folder / "progress.json").read_text("utf-8"))["points"]}
    hidden = [
        (re.compile(rf"(?<!\w){re.escape(entry['name'])}(?!\w)"), entry["name"], points_in(entry.get("req", "unknown")))
        for kind in ("characters", "sets")
        for entry in roster[kind].values()
        if entry.get("req", "unknown")
    ]
    guides, problems = compile_guides([content], game, set(before))
    lore, _, issues = compile_lore(content.parent / "lore", set(before))
    problems += issues

    def walk(node: object, done: set[str], guide: str) -> None:
        if isinstance(node, list):
            for value in node:
                walk(value, done, guide)
        if not isinstance(node, dict):
            return
        if "req" in node:
            done = done | reached(points_in(node["req"]), before)
        if node.get("t") == "ref":
            kind = KINDS.get(node["kind"])
            if kind and node["id"] not in roster[kind]:
                problems.append(f"{game}/{guide}: nothing is called {node['kind']}:{node['id']}")
            return
        for key in ("title", "summary", "v", "alt", "hint", "safeTitle"):
            text = node.get(key) or ""
            for pattern, name, needed in hidden:
                if pattern.search(text) and not needed <= (done if key not in {"hint", "safeTitle"} else set()):
                    problems.append(f"{game}/{guide}: {name!r} is written out in {text[:100]!r}")
        for key, value in node.items():
            if key not in {"req", "sources", "external"}:
                walk(value, done, guide)

    for guide in [*guides, *lore["stories"]]:
        walk(guide, set(), guide["id"])
    return problems


def main(data: Path) -> int:
    problems = []
    for content in sorted(ROOT.glob("games/*/content/guides")):
        game = content.parent.parent.name
        rosters = sorted((data / "published/v1" / game).glob("*/roster.json"), key=lambda p: p.parent.stat().st_mtime)
        if not rosters:
            print(f"skip {game}: no synced roster to compare with")
            continue
        problems += check(game, content, rosters[-1].parent)
    print("\n".join(problems) or "ok   no names given away")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(Path(sys.argv[1])))
