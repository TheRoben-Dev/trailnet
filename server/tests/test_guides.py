from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

from trailnet.config import REPO, Config
from trailnet.guides import compile_guide

HEAD = """---
id: guide-900
topic: {topic}
title: T
summary: S
gameVersion: "1.0"
sources: [{{ label: Somewhere }}]
author: Test
reviewed: 2026-01-01
status: draft
{extra}
---
"""


def compiled(body: str, topic: str = "system", extra: str = "") -> tuple[Any, list[str]]:
    return compile_guide(HEAD.format(topic=topic, extra=extra) + body, {"p1", "p2"})


def gates(node: Any) -> list[Any]:
    if isinstance(node, dict):
        own = [node["req"]] if node.get("t") == "gate" else []
        return own + [g for v in node.values() for g in gates(v)]
    return [g for v in node for g in gates(v)] if isinstance(node, list) else []


def test_every_kind_of_gate() -> None:
    guide, problems = compiled(
        "a [[b|requires=p1|hint=c]] d\n\n## H {requires=\"p1\"}\n\nunder\n\n::: spoiler any=\"p1,p2\"\nblock\n:::\n\n![x](y.png){requires=\"p2\"}\n",
    )
    assert problems == []
    assert len(gates(guide["blocks"])) == 4


@pytest.mark.parametrize("line", ["|---|---|", "| --- | :-: |", "|-|-|"])
def test_the_line_under_a_table_head_is_not_a_row(line: str) -> None:
    guide, _ = compiled(f"| A | B |\n{line}\n| 1 | [[2|requires=p1]] |\n")
    assert [len(row) for row in guide["blocks"][0]["rows"]] == [2]


@pytest.mark.parametrize(("body", "word"), [
    ("[[x|requires=nope]]", "nope"), ("::: spoiler requires=\"nope\"\nx\n:::", "nope"), ("::: spoiler\nx\n:::", "no requirement"),
    ("::: spoiler requires=\"p1\"\nSECRET", "never closed"), ("::: spoiler reqires=\"p1\"\nx\n:::", "unknown spoiler attribute"),
])
def test_mistakes_are_reported_and_hide_the_content(body: str, word: str) -> None:
    guide, problems = compiled(body)
    assert any(word in p for p in problems)
    assert gates(guide["blocks"])
    # Nothing outside a gate carries the text, and the gate can't be met by accident.
    if word in {"nope", "no requirement"}:
        assert "p1" not in json.dumps(gates(guide["blocks"]))


def test_story_guides_need_a_tag() -> None:
    guide, problems = compiled("text", topic="boss")
    assert problems and guide["req"]
    guide, problems = compiled("text", topic="boss", extra="spoilerFree: true")
    assert not problems and "req" not in guide


def test_ids_that_hint_at_the_story_and_missing_sources_are_refused() -> None:
    text = HEAD.format(topic="system", extra="")
    assert compile_guide(text.replace("guide-900", "the-traitor") + "x", set())[0] is None
    assert compile_guide(text.replace("sources: [{ label: Somewhere }]", "sources: []") + "x", set())[0] is None


def test_unsafe_links_are_refused() -> None:
    _, problems = compiled("[x](javascript:alert(1))")
    assert problems


def test_ci_check_fails_on_a_tag_for_a_missing_mission(config: Config) -> None:
    guide: Path = config.games / "lanternfall/content/guides/guide-001.md"
    run = [sys.executable, "-m", "trailnet.cli", "check"]
    assert subprocess.run(run, cwd=REPO / "server", capture_output=True).returncode == 0
    guide.write_text(guide.read_text().replace("requires=reef", "requires=reeef", 1))
    result = subprocess.run(run, cwd=REPO / "server", capture_output=True, text=True)
    assert result.returncode == 1 and "reeef" in result.stdout
