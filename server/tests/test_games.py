from __future__ import annotations

import shutil
import sys
from pathlib import Path

import pytest

from trailnet.config import REPO
from trailnet.games import load_games


def test_games_can_share_code(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    """games/shared is no game, and the copy next to a game is the one it gets."""
    for name in [m for m in sys.modules if m.startswith("trailnet_shared")]:
        monkeypatch.delitem(sys.modules, name)
    shutil.copytree(REPO / "testing/games/lanternfall", tmp_path / "lanternfall")
    shared, module = tmp_path / "shared/server", tmp_path / "lanternfall/server/__init__.py"
    shared.mkdir(parents=True)
    (shared / "__init__.py").write_text("")
    (shared / "lamps.py").write_text("LIT = 7\n")
    module.write_text(module.read_text() + "\nfrom trailnet_shared.lamps import LIT\n")
    games = load_games(tmp_path)
    assert [g.id for g in games] == ["lanternfall"] and games[0].server is not None
    assert sys.modules["trailnet_game_lanternfall"].LIT == 7
    # The next game brings its own copy, and nothing of the old one stays.
    (tmp_path / "next").mkdir()
    shutil.copytree(tmp_path / "shared", tmp_path / "next/shared", ignore=shutil.ignore_patterns("__pycache__"))
    shutil.copytree(tmp_path / "lanternfall", tmp_path / "next/lanternfall", ignore=shutil.ignore_patterns("__pycache__"))
    (tmp_path / "next/shared/server/lamps.py").write_text("LIT = 8\n")
    load_games(tmp_path / "next")
    assert sys.modules["trailnet_game_lanternfall"].LIT == 8
    for name in [m for m in sys.modules if m.startswith("trailnet_shared")]:
        del sys.modules[name]
