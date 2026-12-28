from __future__ import annotations

import copy
import json
import re
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from ark_saved import inputs, part, raw

from trailnet.games import Player, SourceError, load_game
from trailnet.lore import compile_lore

GAME = load_game(Path(__file__).parents[2])
upstream, notes, rates = part(GAME, "upstream"), part(GAME, "notes"), part(GAME, "rates")


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def files() -> dict[str, Any]:
    built: dict[str, Any] = GAME.server.build(inputs(GAME), load)
    return built


def by_id(files: dict[str, Any]) -> dict[str, Any]:
    return {c["id"]: c for c in files["creatures"]["items"]}


def test_a_creature_has_what_the_pages_need(files: dict[str, Any]) -> None:
    rex = by_id(files)["rex"]
    assert (rex["name"], rex["how"], rex["from"], rex["flies"]) == ("Rex", "knock", "", False)
    assert "Rex_Character_BP" in rex["classes"]
    assert rex["stats"][0][0] == 1100 and len(rex["stats"]) == 6
    assert {"Exceptional Kibble", "Raw Meat"} <= {name for name, _, _ in rex["tame"]["eats"]}
    assert rex["raise"]["egg"] > 0 and rex["raise"]["warm"] == [32, 34]
    assert by_id(files)["otter"]["raise"]["egg"] == 0 and by_id(files)["otter"]["how"] == "hand"


def test_ids_are_unique_and_safe_in_an_address(files: dict[str, Any]) -> None:
    items = files["creatures"]["items"]
    assert len(by_id(files)) == len(items) and all(re.fullmatch(r"[a-z0-9-]+", c["id"]) for c in items)


def test_event_creatures_nobody_can_tame_are_left_out(files: dict[str, Any]) -> None:
    assert not [c["name"] for c in files["creatures"]["items"] if c["name"].startswith("Zombie")]


def test_pictures_and_their_masks_are_downloaded_under_our_own_names(files: dict[str, Any]) -> None:
    assets = GAME.server.assets(inputs(GAME))
    named = [i for c in files["creatures"]["items"] for i in c["images"]]
    assert named and {*named, "cover.jpg"} == {*assets}
    assert all(re.fullmatch(r"[a-z0-9-]+\.png", n) for n in named) and all(url.startswith("https://") for url in assets.values())
    picture, mask = by_id(files)["rex"]["images"]
    assert assets[picture].endswith("Rex_ASA.png") and assets[mask].endswith("Rex_ASA_m.png")


def test_it_works_before_the_first_sync() -> None:
    built = GAME.server.build({}, load)
    assert (built["creatures"]["items"], built["news"]) == ([], []) and built["progress"]["points"]


def test_a_source_that_changed_shape_is_refused() -> None:
    good = inputs(GAME)
    for broken in ({**good["creatures"], "creatures": []}, {**good["creatures"], "creatures": good["creatures"]["creatures"][:3]}):
        with pytest.raises(SourceError):
            upstream.validate_creatures(broken)
    with pytest.raises(SourceError):
        upstream.validate_pictures(good["pictures"])  # Far fewer than there should be.


def test_a_creature_without_numbers_is_skipped_and_not_guessed() -> None:
    values = copy.deepcopy(raw()["values"])
    for listed in (values["ascended"], values["evolved"]):
        for s in listed["species"]:
            if s["blueprintPath"].endswith("Rex_Character_BP.Rex_Character_BP"):
                s.pop("fullStatsRaw", None)
    assert "rex" not in {c["id"] for c in upstream.creatures(values)}


def test_news_says_what_was_added(files: dict[str, Any]) -> None:
    new, dragons, enigma = files["news"]
    assert (new["title"], new["added"]) == ("ARK: Made-up Island", [])
    assert dragons["title"] == "Dragontopia" and dragons["added"]
    assert enigma["title"] == "Enigmasaur" and enigma["added"]


def test_hidden_guardians_wait_for_a_point_that_exists(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    guardians = [b for g in files["checklist"]["groups"] for b in g["guardians"]]
    assert {b["req"] for b in guardians if b.get("req")} <= points and all(set(p["requires"]) <= points for p in files["progress"]["points"])
    keys = [f"{g['id']}/{x['id']}" for g in files["checklist"]["groups"] for x in g["guardians"]]
    assert len(keys) == len(set(keys))
    for g in files["checklist"]["groups"]:
        assert len({a["id"] for a in g["artifacts"]}) == len(g["artifacts"])


def test_reminders_for_young_ones(files: dict[str, Any]) -> None:
    grown = datetime(2026, 12, 25, 9, tzinfo=UTC)
    baby = {"of": "rex", "name": "", "born": 0, "grown": grown.timestamp() * 1000}
    facts = {"baby/a": json.dumps(baby), "baby/b": json.dumps({**baby, "name": "Tinder"}), "baby/c": "{",
             "baby/d": json.dumps({"of": "nobody", "grown": 1}), "baby/e": None, "tame/a": "{}"}
    found = GAME.server.reminders(files, Player(facts, files["progress"], {}))
    assert [(r.key, r.kind, r.name, r.at) for r in found] == [("baby/a", "nursery", "Rex", grown), ("baby/b", "nursery", "Tinder", grown)]


def test_lore(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    shelves, texts, problems = compile_lore(GAME.content / "lore", points, None, files["entries"])
    assert problems == [] and len(shelves["entries"]) == len(load("entries")) == len(files["entries"])
    assert {e["topic"] for e in shelves["entries"]} == {s["id"] for s in shelves["shelves"]}
    first = next(e for e in shelves["entries"] if e["title"] == "Helena's notes: sunrise")
    # The set is open from the start, and only the note with a name from later waits.
    said = json.dumps(texts[first["id"]])
    assert "req" not in first and said.count('"gate"') == 1 and '"req": "b7"' in said and "Note 10" in said


PAGE = """intro {{Include}}
==Island notes==
{{Explorer Note
| title = One
| transcript = Salve.
| translation = Hello [[The Island|island]].<br/><br/>''Second'' {{ItemLink|Rex|text=a}} part = whole.
| location = {{Loc|map=X|at=1, 2}} on [[A|B]]
}}
{{Explorer Note
| title = Two
| text = <small>[Left Pane]</small><br/>A stone. <nowiki>[</nowiki>sighs.<nowiki>]</nowiki>
}}
== Empty ==
nothing
"""


def test_notes_are_read_out_of_a_wiki_page() -> None:
    assert notes.written(PAGE) == {"Island notes": ["Hello island.\n\nSecond  part = whole.", "A stone. [sighs.]"]}


def test_notes_are_only_downloaded_again_when_a_page_changed() -> None:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.params["rvprop"])
        pages = [{"title": f"Explorer Notes/{w}", "revisions": [{"revid": 5, "slots": {"main": {"content": PAGE}}}]} for w in notes.WRITERS]
        return httpx.Response(200, json={"query": {"pages": pages}})

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        first = notes.fetch(client, None)
        assert notes.fetch(client, first) is first and asked == ["ids|content", "ids"]
        notes.fetch(client, {**first, "versions": {}})
        assert asked[2:] == ["ids", "ids|content"]
    with pytest.raises(SourceError):
        notes.validate(first)


def test_rates_of_the_official_servers(files: dict[str, Any]) -> None:
    text = "TamingSpeedMultiplier=4.5\r\nEggHatchSpeedMultiplier=4.0\nBabyMatureSpeedMultiplier=4.0\nBabyCuddleIntervalMultiplier=0.6\nbEnable=True\n"
    assert rates.rates(text) == {"tame": 4.5, "hatch": 4, "grow": 4, "cuddle": 0.6}
    with pytest.raises(SourceError):
        rates.rates("TamingSpeedMultiplier=4.5")
    # Those that haven't been read aren't offered with made-up numbers.
    assert [(s["id"], s["tame"]) for s in files["rates"]] == [("official", 1), ("small", 4.5), ("single", 2.5)]
    assert [s["id"] for s in GAME.server.build({}, load)["rates"]] == ["official", "single"]
