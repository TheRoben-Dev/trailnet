from __future__ import annotations

import json
from typing import Any

import pytest
import yaml
from saved import inputs

from trailnet.config import REPO
from trailnet.files import dumps
from trailnet.games import Player, load_game

GAME = load_game(REPO / "games/hsr")
UNLOCKED = {"q/m1011503": True}


@pytest.fixture(scope="module")
def files() -> dict[str, Any]:
    built = GAME.server.build(inputs(GAME), lambda n: yaml.safe_load((GAME.content / f"{n}.yaml").read_text("utf-8")))
    return json.loads(dumps(built))


def names(files: dict[str, Any], facts: dict[str, Any], show: dict[str, bool] | None = None) -> dict[str, list[str]]:
    assert GAME.server.reminders
    out: dict[str, list[str]] = {}
    for r in GAME.server.reminders(files, Player(facts, files["progress"], show or {})):
        out.setdefault(r.kind, []).append(f"{r.name} {r.verb} {r.at:%Y-%m-%dT%H}")
    return out


def test_events_follow_the_players_level_and_leave_warps_out(files: dict[str, Any]) -> None:
    low, high = names(files, {"level": 20})["events"], names(files, {})["events"]
    assert "Gift of Odyssey ends 2027-01-31T02" in low and not any("Containment" in n for n in low)
    assert any("Containment" in n for n in high) and not any("Warp" in n for n in high)


def test_each_endgame_reset_is_there_once_and_only_when_unlocked(files: dict[str, Any]) -> None:
    assert "endgame" not in names(files, {})
    found = names(files, UNLOCKED)["endgame"]
    assert len(found) == len(set(found)) and "Pure Fiction resets 2027-02-22T02" in found
    assert not any(":" in n.split(" resets")[0] for n in found)


def test_a_cycle_known_from_both_sources_is_one_reminder(files: dict[str, Any]) -> None:
    both = json.loads(json.dumps(files))
    mode = next(a for a in both["activities"] if a["id"] == "as")
    mode["to"] = "2027-02-08T04:00:00+00:00"
    assert len([n for n in names(both, UNLOCKED)["endgame"] if n.startswith("Apocalyptic Shadow resets 2027-02-08")]) == 1


def test_only_marked_warps_and_no_hidden_names(files: dict[str, Any]) -> None:
    changed = {**files, "banners": [
        {"id": "b1", "characters": ["1308"], "from": "2027-01-01T00:00:00+00:00", "to": "2027-01-09T00:00:00+00:00"},
        {"id": "b2", "characters": ["1308"], "from": "2027-01-01T00:00:00+00:00", "to": None},
        {"id": "b3", "name": "Somebody New", "req": "m1054007", "from": "2027-01-01T00:00:00+00:00", "to": None},
    ]}
    who = files["roster"]["characters"]["1308"]["name"]
    assert "banners" not in names(changed, {})
    marks = {f"remind/banner/b{i}": True for i in (1, 2, 3)}
    hidden = names(changed, marks)["banners"]
    assert len(hidden) == 4 and all(n.startswith("A warp you marked") for n in hidden)
    assert names(changed, {**marks, "own/1308": True})["banners"][0] == f"The warp for {who} starts 2027-01-01T00"
    # One that is planned counts as marked, unless its own switch is off.
    assert len(names(changed, {"plan/goal/b1": 1})["banners"]) == 2
    assert "banners" not in names(changed, {"plan/goal/b1": 1, "remind/banner/b1": False})
    assert names(changed, marks, {"roster": True})["banners"][-1].startswith("The warp for Somebody New starts")


def test_an_event_that_names_someone_hidden_gets_a_neutral_name(files: dict[str, Any]) -> None:
    event = {"from": "2027-01-01T00:00:00Z", "to": "2027-01-09T00:00:00Z", "news": "1498", "name": {"text": "Spoiler", "refs": ["char:1308"]}}
    changed = {**files, "news": {**files["news"], "calendar": [event]}}
    assert names(changed, {})["events"] == ["An event beyond your trail ends 2027-01-09T00"]
    assert names(changed, {}, {"roster": True})["events"] == ["Spoiler ends 2027-01-09T00"]


def test_nothing_synced_means_nothing_to_say() -> None:
    built = GAME.server.build({}, lambda n: yaml.safe_load((GAME.content / f"{n}.yaml").read_text("utf-8")))
    assert "events" not in names(json.loads(dumps(built)), {})
