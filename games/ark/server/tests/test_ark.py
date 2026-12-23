from __future__ import annotations

import copy
import json
import re
import sys
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from ark_saved import inputs, part, raw

from trailnet.games import Player, SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
upstream, dataset = part(GAME, "upstream"), part(GAME, "dataset")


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
