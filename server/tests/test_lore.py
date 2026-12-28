from __future__ import annotations

from pathlib import Path

import pytest

from trailnet.lore import Terms, clean, closed, compile_lore, compile_shelves, compile_story, entry, every, line, passages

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


def test_a_story_can_have_a_video() -> None:
    node, problems = compile_story(story(gate="requires: p1\nvideo: { id: a-b_c123456, seconds: 90 }"), {"p1"}, {"sea"})
    assert node is not None and node["video"] == {"id": "a-b_c123456", "seconds": 90} and problems == []


@pytest.mark.parametrize("video", [
    "a-b_c123456", "{ id: a-b_c123456 }", '{ id: "x/../12345", seconds: 9 }',
    '{ id: a-b_c123456, seconds: "9" }', "{ id: 'a?b=c123456', seconds: 9 }",
])
def test_a_video_must_be_an_id_and_a_length(video: str) -> None:
    node, problems = compile_story(story(gate=f"requires: p1\nvideo: {video}"), {"p1"}, {"sea"})
    assert node is None and "video" in problems[0]


def test_a_shelf_keeps_its_name_to_itself_unless_told_otherwise() -> None:
    shelf = {"id": "sea", "title": "T", "about": "A"}
    [bare, gated, free], problems = compile_shelves([shelf, {**shelf, "requires": "p1"}, {**shelf, "spoilerFree": True}], {"p1"})
    assert ("req" in bare, "req" in gated, "req" in free) == (True, True, False)
    assert len(problems) == 1


def test_stories_stand_in_the_order_of_their_shelves(tmp_path: Path) -> None:
    (tmp_path / "shelves.yaml").write_text("- {id: sea, title: A, about: a, spoilerFree: true}\n- {id: land, title: B, about: b, requires: p1}\n")
    for number, topic, order in [("901", "land", "1"), ("902", "sea", "2"), ("903", "sea", "1")]:
        (tmp_path / f"lore-{number}.md").write_text(story(topic, order).replace("lore-900", f"lore-{number}"))
    lore, _, problems = compile_lore(tmp_path, {"p1"})
    assert problems == []
    assert [s["id"] for s in lore["stories"]] == ["lore-903", "lore-902", "lore-901"]
    assert compile_lore(tmp_path / "none", {"p1"}) == ({"shelves": [], "stories": [], "entries": []}, {}, [])


def test_the_games_own_entries_are_listed_without_their_text(tmp_path: Path) -> None:
    (tmp_path / "shelves.yaml").write_text("- {id: sea, title: A, about: a, spoilerFree: true}\n")
    parts = [("One", "Hello.", None), ("Two", "Later.", "p2")]
    good, lost = entry("a", "sea", "T", "", parts, "p1"), entry("b", "land", "T", "", parts, None)
    unknown = entry("c", "sea", "T", "", [(None, "x", "nope")], {"all": ["p1", "nope"]})
    lore, texts, problems = compile_lore(tmp_path, {"p1", "p2"}, None, [good, lost, unknown])
    assert [e["id"] for e in lore["entries"]] == [good["id"], unknown["id"]] and "Hello" not in str(lore)
    assert "a" != good["id"] and len(problems) == 1 and "land" in problems[0]
    assert [b["t"] for b in texts[good["id"]]] == ["h", "p", "gate"] and texts[good["id"]][2]["req"] == "p2"
    # A mission nobody knows can't be finished, so both the entry and the part of it stay hidden.
    assert lore["entries"][1]["req"] == texts[unknown["id"]][0]["req"] == {"all": ["!unknown"]}


@pytest.mark.parametrize("req", ["nope", {"all": []}, {"any": ["p1", "nope"]}, {"all": ["p1"], "any": ["p1"]}, 7, {}])
def test_broken_requirements_close(req: object) -> None:
    assert closed({"req": req}, {"p1"})["req"] == {"all": ["!unknown"]}


def test_a_text_waits_for_every_name_in_it() -> None:
    terms = Terms({"Mara": "p1", "Mara Deep": "p2", "Open": None})
    assert terms.req("<i>Mara</i> Deep and Marathon") == "p2"
    assert terms.req("Mara, Open") == "p1" and terms.req("Marathon") is None
    assert every(None, "p1", {"all": ["p1", "p2"]}) == {"all": ["p1", "p2"]} and every(None) is None
    assert Terms({}).req("anything") is None


def test_markup() -> None:
    text = '<align="center"><b>Title</b></align>\\n\\nOne <unbreak>line</unbreak>\\n<i>two\\nthree</i>\\n\\n<align="right">— Me</align>'
    title, body, name = passages(text)
    assert title == {"t": "p", "c": [{"t": "b", "c": [{"t": "text", "v": "Title"}]}], "align": "center"}
    assert [n["t"] for n in body["c"]] == ["text", "text", "br", "i", "br", "i"] and "align" not in body
    assert name["align"] == "right"
    assert passages("a < b and c > d")[0]["c"][0]["v"] == "a < b and c > d"
    assert passages("  \\n \n<b></b>") == []


@pytest.mark.parametrize(("text", "said"), [
    ("{F#She}{M#He} waves", "They waves"), ("{M#his}{F#her} hat", "their hat"), ("{F#queen}{M#king}", "queen/king"),
    ("Hi {NICKNAME}", "Hi Trailblazer"), ("{RUBY_B#Time}Oronyx{RUBY_E#}", "Oronyx (Time)"), ("see {TEXTJOIN#12}", "see …"),
])
def test_what_the_game_fills_in(text: str, said: str) -> None:
    assert clean(text) == said


def test_titles_have_no_markup() -> None:
    assert line("<i>Hello</i>\\n  there") == "Hello there"
