from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml
from saved import inputs, part, read

from trailnet.games import SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
adapter = part(GAME, "achievements")


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


def item(files: dict[str, Any], aid: str) -> dict[str, Any]:
    found: dict[str, Any] = next(i for i in files["achievements"]["items"] if i["id"] == aid)
    return found


def test_what_has_to_be_known_before_an_achievement_is_shown() -> None:
    files = GAME.server.build(inputs(GAME), load)
    assert files["achievements"]["version"] == "4.7" and len(files["achievements"]["groups"]) == 9
    # Harmless, and in a group about the account.
    assert "req" not in item(files, "4010102") and "req" not in item(files, "4070606") and item(files, "4010101")["secret"] is True
    # The version that brought it, for story text that names nothing we know.
    assert item(files, "4030103")["req"] == "m1011503" and item(files, "4034602")["req"] == "m1043677"
    # A mission it names, on top of that.
    assert item(files, "4051001")["req"] == {"all": [{"all": ["m1011001", "m2000100"]}, "m1021501"]}
    points = {p["id"] for p in files["progress"]["points"]}
    assert set(load("achievements")["added"].values()) <= points


def test_a_new_version_waits_for_the_newest_story() -> None:
    source = inputs(GAME)
    source["achievements"]["items"] = [
        {"id": "4036101", "name": "New", "group": "3"}, {"id": "odd", "name": "New", "group": "3"}, {"id": "4990101", "name": "New", "group": "99"},
    ]
    files = GAME.server.build(source, load)
    assert {i["req"] for i in files["achievements"]["items"]} == {"m1054705"}
    assert files["achievements"]["items"][2]["group"] == "other"


def test_player_and_controls_are_written_out() -> None:
    names = {i["id"]: i for i in adapter.normalize(read("achievements"))["items"]}
    assert not [i for i in names.values() if "{" in i["name"] + i.get("about", "")]
    assert names["4053320"]["about"] == "Speak with Trailblazer's Captain Billboard"


def test_a_short_or_changed_list_is_refused() -> None:
    with pytest.raises(SourceError):
        adapter.validate(adapter.normalize(read("achievements")))
    with pytest.raises(SourceError):
        adapter.normalize({"1": {"title": "No other fields"}})
