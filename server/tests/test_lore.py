from __future__ import annotations

from pathlib import Path

import pytest

from trailnet.lore import compile_lore, compile_shelves, compile_story

STORY = """---
id: lore-900
topic: {topic}
order: {order}
title: T
summary: S
gameVersion: "1.0"
sources: [{{ label: Somewhere }}]
author: Test
reviewed: 2026-01-01
status: draft
{gate}
---
Once upon a time.
"""


def story(topic: str = "sea", order: str = "1", gate: str = "requires: p1") -> str:
    return STORY.format(topic=topic, order=order, gate=gate)


def test_a_story_without_a_gate_is_reported_and_hidden() -> None:
    node, problems = compile_story(story(gate=""), {"p1"}, {"sea"})
    assert node is not None
    assert "req" in node
    assert any("spoilerFree" in p for p in problems)


@pytest.mark.parametrize(("source", "word"), [
    (story(topic="land"), "land"), (story(order="first"), "whole number"), (story(gate="requires: nope"), "nope"),
])
def test_mistakes_are_reported(source: str, word: str) -> None:
    assert any(word in p for p in compile_story(source, {"p1"}, {"sea"})[1])


def test_a_shelf_keeps_its_name_to_itself_unless_told_otherwise() -> None:
    shelf = {"id": "sea", "title": "T", "about": "A"}
    [bare, gated, free], problems = compile_shelves([shelf, {**shelf, "requires": "p1"}, {**shelf, "spoilerFree": True}], {"p1"})
    assert ("req" in bare, "req" in gated, "req" in free) == (True, True, False)
    assert len(problems) == 1


def test_stories_stand_in_the_order_of_their_shelves(tmp_path: Path) -> None:
    (tmp_path / "shelves.yaml").write_text("- {id: sea, title: A, about: a, spoilerFree: true}\n- {id: land, title: B, about: b, requires: p1}\n")
    for number, topic, order in [("901", "land", "1"), ("902", "sea", "2"), ("903", "sea", "1")]:
        (tmp_path / f"lore-{number}.md").write_text(story(topic, order).replace("lore-900", f"lore-{number}"))
    lore, problems = compile_lore(tmp_path, {"p1"})
    assert problems == []
    assert [s["id"] for s in lore["stories"]] == ["lore-903", "lore-902", "lore-901"]
    assert compile_lore(tmp_path / "none", {"p1"}) == ({"shelves": [], "stories": []}, [])
