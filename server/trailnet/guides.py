"""Compiles guide Markdown to a small JSON tree with a spoiler requirement on any node.

Supported: headings, paragraphs, lists, tables, images, links, bold, italic, code, and gates:

    ## Heading {requires="m1" hint="Safe text"}       the section up to the next heading of that level
    ::: spoiler any="m1,m2" hint="..." important      a block, closed by a line with :::
    [[hidden words|requires=m1|hint=safe words]]      a phrase
    ![alt](asset){requires="m1"}                      an image
    [text](char:1308)  or  {{char:1308}}              a link to a game entry; its name is resolved later

Anything that can't be resolved becomes a requirement nobody can meet, so mistakes hide text.
"""

from __future__ import annotations

import re
from collections.abc import Callable
from datetime import date
from pathlib import Path
from typing import Any

import yaml

Node = dict[str, Any]
UNKNOWN = "!unknown"  # Never a real progress point, so it is never met.
TOPICS = {"character", "team", "quest", "boss", "endgame", "beginner", "system"}
STORY_TOPICS = {"quest", "boss"}
STATUSES = {"draft", "reviewed"}
REQUIRED = {"id", "topic", "title", "summary", "gameVersion", "sources", "author", "reviewed", "status"}
OPTIONAL = {"requires", "requiresAny", "spoilerFree", "safeTitle", "related", "refs", "external"}

ATTR = re.compile(r'([a-z]+)(?:=(?:"([^"]*)"|([^\s"|}]+)))?')
HEADING = re.compile(r"^(#{2,4})\s+(.*?)(?:\s*\{([^{}]*)\})?\s*$")
IMAGE = re.compile(r"^!\[([^\]]*)\]\(([^)\s]+)\)(?:\{([^}]*)\})?$")
INLINE = re.compile(
    r"\[\[(?P<gate>.+?)\]\]|\{\{(?P<ref>[a-z]+:[A-Za-z0-9_-]+)\}\}|\[(?P<label>[^\]]+)\]\((?P<href>[^)\s]+)\)"
    r"|\*\*(?P<bold>.+?)\*\*|\*(?P<italic>[^*]+)\*|`(?P<code>[^`]+)`"
)


class Compiler:
    def __init__(self, points: set[str]):
        self.points = points
        self.problems: list[str] = []
        self.headings = 0

    def requirement(self, attrs: dict[str, str]) -> Node:
        def ids(value: str) -> list[str]:
            found = [v.strip() for v in value.split(",") if v.strip()]
            for v in found:
                if v not in self.points:
                    self.problems.append(f"requirement {v!r} is not a known progress point")
            return [v if v in self.points else UNKNOWN for v in found] or [UNKNOWN]

        for key in attrs:
            if key not in {"requires", "all", "any", "hint", "important"}:
                self.problems.append(f"unknown spoiler attribute {key!r}")
        every = attrs.get("requires") or attrs.get("all")
        some = attrs.get("any")
        if every is None and some is None:
            self.problems.append("a spoiler gate has no requirement")
            return {"all": [UNKNOWN]}
        rule: list[Any] = ids(every) if every is not None else []
        if some is not None:
            rule.append({"any": ids(some)})
        return {"all": rule}

    def gate(self, attrs: dict[str, str], **content: Any) -> Node:
        node: Node = {"t": "gate", "req": self.requirement(attrs), **content}
        if attrs.get("hint"):
            node["hint"] = attrs["hint"]
        if "important" in attrs:
            node["important"] = True
        return node

    def inline(self, text: str) -> list[Node]:
        out: list[Node] = []
        end = 0
        for m in INLINE.finditer(text):
            if m.start() > end:
                out.append({"t": "text", "v": text[end : m.start()]})
            end = m.end()
            if m["gate"] is not None:
                body, *rest = m["gate"].split("|")
                attrs = {}
                for part in rest:
                    key, _, value = part.partition("=")
                    attrs[key.strip()] = value.strip().strip('"')
                out.append(self.gate(attrs, c=self.inline(body)))
            elif m["ref"] is not None:
                kind, _, ref = m["ref"].partition(":")
                out.append({"t": "ref", "kind": kind, "id": ref})
            elif m["href"] is not None:
                if m["href"].startswith("https://"):
                    out.append({"t": "a", "href": m["href"], "c": self.inline(m["label"])})
                elif re.fullmatch(r"[a-z]+:[A-Za-z0-9_-]+", m["href"]) and "script" not in m["href"]:
                    kind, _, ref = m["href"].partition(":")
                    out.append({"t": "ref", "kind": kind, "id": ref, "c": self.inline(m["label"])})
                else:
                    self.problems.append(f"link target {m['href']!r} is not allowed")
                    out.extend(self.inline(m["label"]))
            elif m["bold"] is not None:
                out.append({"t": "b", "c": self.inline(m["bold"])})
            elif m["italic"] is not None:
                out.append({"t": "i", "c": self.inline(m["italic"])})
            else:
                out.append({"t": "code", "v": m["code"]})
        if end < len(text):
            out.append({"t": "text", "v": text[end:]})
        return out

    def blocks(self, lines: list[str]) -> list[Node]:
        out: list[Node] = []
        i = 0
        while i < len(lines):
            line = lines[i].rstrip()
            if not line:
                i += 1
                continue
            if line.startswith(":::"):
                if not line[3:].strip().startswith("spoiler"):
                    self.problems.append(f"unknown block {line!r}")
                close = next((j for j in range(i + 1, len(lines)) if lines[j].strip() == ":::"), None)
                if close is None:
                    self.problems.append("a spoiler block is never closed, so the rest of the guide is hidden")
                    close = len(lines)
                attrs = parse_attrs(line[3:].strip().removeprefix("spoiler"))
                out.append(self.gate(attrs, blocks=self.blocks(lines[i + 1 : close])))
                i = close + 1
                continue
            heading = HEADING.match(line)
            if heading:
                level = len(heading[1])
                self.headings += 1
                node: Node = {"t": "h", "level": level, "id": f"s{self.headings}", "c": self.inline(heading[2])}
                i += 1
                if heading[3] is None:
                    out.append(node)
                    continue
                stop = i
                while stop < len(lines):
                    following = HEADING.match(lines[stop].rstrip())
                    if following and len(following[1]) <= level:
                        break
                    stop += 1
                out.append(self.gate(parse_attrs(heading[3]), blocks=[node, *self.blocks(lines[i:stop])]))
                i = stop
                continue
            image = IMAGE.match(line)
            if image:
                picture: Node = {"t": "img", "alt": image[1], "src": image[2]}
                out.append(self.gate(parse_attrs(image[3]), blocks=[picture]) if image[3] else picture)
                i += 1
                continue
            if line.startswith("|"):
                rows = []
                while i < len(lines) and lines[i].startswith("|"):
                    if not re.fullmatch(r"\|[\s:|-]*-[\s:|-]*", lines[i].strip()):
                        rows.append([c.strip() for c in lines[i].strip().strip("|").split(" | ")])
                    i += 1
                out.append({
                    "t": "table",
                    "head": [self.inline(c) for c in rows[0]] if rows else [],
                    "rows": [[self.inline(c) for c in r] for r in rows[1:]],
                })
                continue
            bullet = re.compile(r"^(?:[-*]|\d+\.)\s+(.*)$")
            if bullet.match(line):
                ordered = line[0].isdigit()
                items: list[str] = []
                while i < len(lines) and lines[i].strip():
                    m = bullet.match(lines[i].strip())
                    if m:
                        items.append(m[1])
                    else:
                        items[-1] += " " + lines[i].strip()
                    i += 1
                out.append({"t": "ol" if ordered else "ul", "items": [self.inline(x) for x in items]})
                continue
            paragraph = []
            while i < len(lines) and lines[i].strip() and not re.match(r"^(:::|#{2,4}\s|\|)", lines[i]):
                paragraph.append(lines[i].strip())
                i += 1
            if not paragraph:  # A line that looks like syntax but isn't, such as "##x".
                paragraph.append(lines[i].strip())
                i += 1
            out.append({"t": "p", "c": self.inline(" ".join(paragraph))})
        return out


def parse_attrs(text: str) -> dict[str, str]:
    return {m[1]: m[2] if m[2] is not None else (m[3] or "") for m in ATTR.finditer(text)}


def read_entry(
    source: str, points: set[str], kind: str, extra: frozenset[str] = frozenset(), may: frozenset[str] = frozenset()
) -> tuple[Node, Node, Compiler] | list[str]:
    """Reads one Markdown file. Returns its metadata, the compiled entry and the compiler, or the problems that make it unusable.

    `kind` is what its id starts with, `extra` holds the metadata fields only this kind has, and `may` those of them that can be left out.
    """
    match = re.match(r"^---\n(.*?)\n---\n(.*)$", source, re.S)
    if not match:
        return ["no metadata block"]
    try:
        meta = yaml.safe_load(match[1])
    except yaml.YAMLError as error:
        return [f"metadata is not valid YAML: {error}"]
    if not isinstance(meta, dict):
        return ["metadata is not a mapping"]
    required = REQUIRED | extra
    problems = [f"metadata field {k!r} is missing" for k in sorted(required - set(meta))]
    problems += [f"metadata field {k!r} is unknown" for k in sorted(set(meta) - required - OPTIONAL - may)]
    if problems:
        return problems
    if not re.fullmatch(rf"{kind}-\d{{3}}", str(meta["id"])):
        problems.append(f"id must look like {kind}-001, because it is part of the URL and must not hint at the story")
    if meta["status"] not in STATUSES:
        problems.append(f"status {meta['status']!r} is not one of {sorted(STATUSES)}")
    if not isinstance(meta["reviewed"], date):
        problems.append("reviewed must be a date")
    sources = meta["sources"]
    if not isinstance(sources, list) or not all(isinstance(s, dict) and "label" in s for s in sources) or not sources:
        problems.append("sources must be a non-empty list of {label, url}")
    if problems:
        return problems

    compiler = Compiler(points)
    requires = {
        k: ",".join(map(str, meta[f] if isinstance(meta[f], list) else [meta[f]]))
        for k, f in (("all", "requires"), ("any", "requiresAny")) if f in meta
    }
    entry: Node = {
        "id": meta["id"], "topic": meta["topic"], "title": meta["title"], "summary": meta["summary"],
        "gameVersion": str(meta["gameVersion"]), "sources": sources, "author": meta["author"],
        "reviewed": meta["reviewed"].isoformat(), "status": meta["status"],
        "related": meta.get("related", []), "refs": meta.get("refs", []), "external": meta.get("external", []),
        "blocks": compiler.blocks(match[2].split("\n")),
    }
    if requires:
        entry["req"] = compiler.requirement(requires)
        if meta.get("safeTitle"):
            entry["safeTitle"] = meta["safeTitle"]
    return meta, entry, compiler


def compile_guide(source: str, points: set[str]) -> tuple[Node | None, list[str]]:
    """Returns the compiled guide, or None if its metadata is unusable, plus every problem found."""
    read = read_entry(source, points, "guide")
    if isinstance(read, list):
        return None, read
    meta, guide, compiler = read
    if meta["topic"] not in TOPICS:
        return None, [f"topic {meta['topic']!r} is not one of {sorted(TOPICS)}"]
    if "req" not in guide and meta["topic"] in STORY_TOPICS and not meta.get("spoilerFree"):
        compiler.problems.append("a story guide needs `requires` or `spoilerFree: true`; it is hidden until then")
        guide["req"] = {"all": [UNKNOWN]}
    return guide, compiler.problems


def collect(
    roots: list[Path], local: Path | None, kind: str, compile_one: Callable[[str], tuple[Node | None, list[str]]]
) -> tuple[list[Node], list[str]]:
    """Compiles every file in the directories. A file in the server's own directory replaces the one with the same id."""
    found: dict[str, Node] = {}
    problems: list[str] = []
    for root in roots:
        for path in sorted(root.glob("*.md")) if root.is_dir() else []:
            entry, issues = compile_one(path.read_text("utf-8"))
            problems += [f"{path.name}: {issue}" for issue in issues]
            if entry is None:
                continue
            if root == local:
                entry["local"] = True
            elif entry["id"] in found:
                problems.append(f"{path.name}: id {entry['id']} is used twice")
            found[entry["id"]] = entry
    for entry in found.values():
        for other in entry["related"]:
            if other not in found:
                problems.append(f"{entry['id']}: related {kind} {other} doesn't exist")
        entry["related"] = [r for r in entry["related"] if r in found]
    return sorted(found.values(), key=lambda e: e["id"]), problems


def compile_guides(
    roots: list[Path], game: str, points: set[str], local: Path | None = None
) -> tuple[list[Node], list[str]]:
    return collect(roots, local, "guide", lambda source: compile_guide(source, points))
