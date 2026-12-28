from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml
from zzz_saved import inputs, part, read

from trailnet.games import SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
adapter = part(GAME, "achievements")


def test_names_groups_and_rules() -> None:
    files = GAME.server.build(inputs(GAME), lambda name: yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8")))
    data = files["achievements"]
    items: dict[str, dict[str, Any]] = {i["id"]: i for i in data["items"]}
    assert len(data["groups"]) == 21 and next(g["name"] for g in data["groups"] if g["id"] == "1005") == "Phaethon's Story"
    assert "2006024" not in items  # It has no text yet.
    assert "about" not in items["2003020"]  # Its text has a gap where an enemy's name belongs.
    assert items["1009002"]["name"] == "Attendant's Good Night Wish / Good Night, My Lady."
    newest = "q42306"
    assert "req" not in items["1001001"] and "req" not in items["1005001"] and items["1001083"]["req"] == newest
    # Named after its chapter, so it opens with that chapter and not with the newest one.
    assert "req" in items["1005017"] and newest not in str(items["1005017"]["req"])


def test_a_short_or_changed_table_is_refused() -> None:
    table, saved = adapter.TABLE, read("achievements")
    rows = part(GAME, "tables").unwrap(saved["table"], table)
    with pytest.raises(SourceError):
        adapter.validate(adapter.normalize({table: rows}, saved["text"]))
    with pytest.raises(SourceError):
        adapter.normalize({table: [{"X": r["JGKGGKEGMJO"]} for r in rows]}, saved["text"])
