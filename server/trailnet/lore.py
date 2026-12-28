"""Compiles a game's stories, `content/lore/*.md`, and the shelves they stand on, `content/lore/shelves.yaml`.

A story is written like a guide (see guides.py), with two differences: its topic is a shelf, with `order` as its place there,
and every story has to say what it gives away. One without `requires` or `spoilerFree: true` stays hidden. A story can also be about
an official video, `video: {id: <the id in its YouTube address>, seconds: <its length>}`, which its page then plays.

A game's own texts stand on the same shelves. A module reads them from its sources and returns them as `entries`, made with
`entry` below. They are published for this server's players only, so none of them is ever in the repository.
"""

from __future__ import annotations

import hashlib
import re
from collections.abc import Iterable
from pathlib import Path
from typing import Any

import yaml

from .guides import UNKNOWN, Compiler, Node, collect, read_entry

VIDEO = re.compile(r"[A-Za-z0-9_-]{11}")


def compile_story(source: str, points: set[str], shelves: set[str]) -> tuple[Node | None, list[str]]:
    read = read_entry(source, points, "lore", frozenset({"order"}), frozenset({"video"}))
    if isinstance(read, list):
        return None, read
    meta, story, compiler = read
    if meta["topic"] not in shelves:
        return None, [f"topic {meta['topic']!r} is not a shelf in shelves.yaml"]
    if type(meta["order"]) is not int:
        return None, ["order must be a whole number"]
    story["order"] = meta["order"]
    if "video" in meta:
        video = meta["video"]
        if not isinstance(video, dict) or set(video) != {"id", "seconds"} or not VIDEO.fullmatch(str(video["id"])) or type(video["seconds"]) is not int:
            return None, ["video must be {id: the 11 characters in its YouTube address, seconds: a whole number}"]
        story["video"] = {"id": str(video["id"]), "seconds": video["seconds"]}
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


def compile_lore(content: Path, points: set[str], local: Path | None = None, entries: Iterable[Node] = ()) -> tuple[Node, Node, list[str]]:
    """Returns the shelves with everything on them, the texts of the game's own entries by id, and every problem found."""
    index = content / "shelves.yaml"
    if not index.is_file():
        return {"shelves": [], "stories": [], "entries": []}, {}, []
    shelves, problems = compile_shelves(yaml.safe_load(index.read_text("utf-8")), points)
    place = {s["id"]: i for i, s in enumerate(shelves)}
    roots = [content, local] if local else [content]
    stories, issues = collect(roots, local, "story", lambda source: compile_story(source, points, set(place)))
    stories.sort(key=lambda s: (place[s["topic"]], s["order"], s["id"]))
    listed: dict[str, Node] = {}
    texts: Node = {}
    for item in entries:
        node = {k: v for k, v in item.items() if k != "blocks"}
        if node["topic"] not in place or node["id"] in listed:
            issues.append(f"entry {node['id']} has no shelf {node['topic']!r}, or is there twice")
            continue
        blocks = [closed(b, points) for b in item["blocks"]]
        listed[node["id"]], texts[node["id"]] = closed(node, points), blocks
    return {"shelves": shelves, "stories": stories, "entries": list(listed.values())}, texts, problems + issues


def closed(node: Node, points: set[str]) -> Node:
    """A requirement with a mission nobody knows can never be met, so what it guards stays hidden."""
    if "req" in node and not set(leaves(node["req"])) <= points:
        return {**node, "req": {"all": [UNKNOWN]}}
    return node


def leaves(req: Any) -> list[str]:
    if isinstance(req, str):
        return [req]
    rules = next(iter(req.values())) if isinstance(req, dict) and len(req) == 1 else []
    return [x for r in rules for x in leaves(r)] or [UNKNOWN]


def every(*reqs: Any) -> Any:
    """One requirement that asks for all of these. None asks for nothing."""
    found: list[Any] = []
    for req in reqs:
        found += [r for r in (req["all"] if isinstance(req, dict) and "all" in req else [req]) if r is not None and r not in found]
    return None if not found else found[0] if len(found) == 1 else {"all": found}


class Terms:
    """Names that give something away, and what has to be finished before a text may say them."""

    def __init__(self, names: dict[str, Any]):
        self.names = {k: v for k, v in names.items() if k and v is not None}
        words = "|".join(re.escape(n) for n in sorted(self.names, key=len, reverse=True))
        self.pattern = re.compile(rf"(?<!\w)(?:{words})(?!\w)") if words else None

    def req(self, *texts: str) -> Any:
        if self.pattern is None:
            return None
        said = {m for text in texts for m in self.pattern.findall(re.sub(r"<[^>]*>", "", text))}
        return every(*(self.names[n] for n in sorted(said)))


Part = tuple[str | None, str, Any]  # A heading, a text with the game's markup, and what this part asks for on top.


def entry(key: str, topic: str, title: str, about: str, parts: list[Part], req: Any, refs: Iterable[str] = ()) -> Node:
    """One of the game's own texts. Its id is a hash, because an address must not say what is behind it."""
    blocks: list[Node] = []
    words = 0
    for n, (heading, text, gate) in enumerate(parts, 1):
        body = passages(text)
        if not body:
            continue
        if heading:
            body.insert(0, {"t": "h", "level": 2, "id": f"s{n}", "c": [{"t": "text", "v": line(heading)}]})
        words += len(text.split())
        blocks += body if gate is None else [{"t": "gate", "req": gate, "blocks": body}]
    return {
        "id": "e" + hashlib.sha256(key.encode()).hexdigest()[:10], "topic": topic, "title": line(title), "summary": line(about),
        "minutes": max(1, round(words / 210)), "refs": list(refs), **({} if req is None else {"req": req}), "blocks": blocks,
    }


NEUTRAL = {("she", "he"): "they", ("her", "him"): "them", ("her", "his"): "their", ("hers", "his"): "theirs",
           ("herself", "himself"): "themself", ("she's", "he's"): "they're", ("miss", "mr."): "", ("ms.", "mr."): "",
           ("girl", "boy"): "youth", ("sister", "brother"): "sibling", ("big sister", "big brother"): "friend"}
FORMS = re.compile(r"\{([FM])#([^{}]*)\}\s?\{([FM])#([^{}]*)\}")
STYLES = {"b": "b", "i": "i"}


def neutral(match: re.Match[str]) -> str:
    """The game picks a word by the player's character, which TrailNet doesn't know."""
    forms = {match[1]: match[2], match[3]: match[4]}
    her, him = forms.get("F", ""), forms.get("M", "")
    if her == him:
        return her
    word = NEUTRAL.get((her.lower(), him.lower()))
    if word is None:
        return f"{her}/{him}"
    return word.capitalize() if her[:1].isupper() else word


def clean(text: str) -> str:
    """Resolves what the game fills in. What can't be resolved becomes an ellipsis."""
    text = FORMS.sub(neutral, text.replace("\\n", "\n").replace("\r", "").replace("\xa0", " ").replace("{NICKNAME}", "Trailblazer"))
    text = re.sub(r"\{RUBY_B#([^{}]*)\}(.*?)\{RUBY_E#\}", r"\2 (\1)", text)
    text = re.sub(r"\{Img#\d+\}|<IconMap:[^>]*>", "", text)
    return re.sub(r"\{[^{}]*\}", "…", text)


def line(text: str) -> str:
    """A title or summary without any markup."""
    return " ".join(re.sub(r"</?[A-Za-z][^<>]*>", "", clean(text)).split())


def passages(text: str) -> list[Node]:
    """The game's markup as paragraphs. An empty line starts a new one, and a single line break stays a line break."""
    out: list[Node] = []
    runs: list[Node] = []
    on = {"b": 0, "i": 0}
    align = [""]
    side = ""

    def flush() -> None:
        while runs and runs[-1]["t"] == "br":
            runs.pop()
        if any(r["t"] != "br" for r in runs):
            out.append({"t": "p", "c": runs.copy(), **({"align": side} if side else {})})
        runs.clear()

    for token in re.split(r"(</?[A-Za-z][^<>]*>|\n)", clean(text)):
        if token == "\n":
            if runs and runs[-1]["t"] == "br":
                flush()
            elif runs:
                runs.append({"t": "br"})
        elif re.fullmatch(r"</?[A-Za-z][^<>]*>", token):
            name = re.split(r"[^a-z]", token.strip("</").lower())[0]
            if name in STYLES:
                on[name] = max(0, on[name] + (-1 if token.startswith("</") else 1))
            elif name == "align":
                value = re.search(r"center|right", token)
                flush()
                align = align[:-1] or [""] if token.startswith("</") else [*align, value[0] if value else ""]
                side = align[-1]
        elif token.strip() or (token and runs and runs[-1]["t"] != "br"):
            node: Node = {"t": "text", "v": token}
            for name in STYLES:
                if on[name]:
                    node = {"t": name, "c": [node]}
            runs.append(node)
    flush()
    return out
