"""Compiles a game's stories, `content/lore/*.md`, and the shelves they stand on, `content/lore/shelves.yaml`.

A story is written like a guide (see guides.py), with two differences: its topic is a shelf, with `order` as its place there,
and every story has to say what it gives away. One without `requires` or `spoilerFree: true` stays hidden.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml

from .guides import UNKNOWN, Compiler, Node, collect, read_entry


def compile_story(source: str, points: set[str], shelves: set[str]) -> tuple[Node | None, list[str]]:
    read = read_entry(source, points, "lore", frozenset({"order"}))
    if isinstance(read, list):
        return None, read
    meta, story, compiler = read
    if meta["topic"] not in shelves:
        return None, [f"topic {meta['topic']!r} is not a shelf in shelves.yaml"]
    if type(meta["order"]) is not int:
        return None, ["order must be a whole number"]
    story["order"] = meta["order"]
    if "req" not in story and not meta.get("spoilerFree"):
        compiler.problems.append("a story needs `requires` or `spoilerFree: true`; it is hidden until then")
        story["req"] = {"all": [UNKNOWN]}
    return story, compiler.problems


def compile_shelves(source: Any, points: set[str]) -> tuple[list[Node], list[str]]:
    """A shelf without `requires` or `spoilerFree: true` keeps its name to itself."""
    shelves, problems = [], []
    for shelf in source:
        compiler = Compiler(points)
        node: Node = {"id": shelf["id"], "title": shelf["title"], "about": shelf["about"]}
        if "requires" in shelf:
            node["req"] = compiler.requirement({"all": str(shelf["requires"])})
        elif not shelf.get("spoilerFree"):
            compiler.problems.append("a shelf needs `requires` or `spoilerFree: true`; its name is hidden until then")
            node["req"] = {"all": [UNKNOWN]}
        problems += [f"shelf {shelf['id']}: {p}" for p in compiler.problems]
        shelves.append(node)
    return shelves, problems


def compile_lore(content: Path, points: set[str], local: Path | None = None) -> tuple[Node, list[str]]:
    index = content / "shelves.yaml"
    if not index.is_file():
        return {"shelves": [], "stories": []}, []
    shelves, problems = compile_shelves(yaml.safe_load(index.read_text("utf-8")), points)
    place = {s["id"]: i for i, s in enumerate(shelves)}
    roots = [content, local] if local else [content]
    stories, issues = collect(roots, local, "story", lambda source: compile_story(source, points, set(place)))
    stories.sort(key=lambda s: (place[s["topic"]], s["order"], s["id"]))
    return {"shelves": shelves, "stories": stories}, problems + issues
