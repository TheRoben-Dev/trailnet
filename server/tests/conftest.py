from __future__ import annotations

import shutil
from pathlib import Path

import pytest

from trailnet.config import REPO, Config
from trailnet.db import migrate

LANTERNFALL = REPO / "testing/games/lanternfall"


@pytest.fixture
def config(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Config:
    """A whole server in a temporary directory, with only the invented test game."""
    games = tmp_path / "games"
    shutil.copytree(LANTERNFALL, games / "lanternfall")
    monkeypatch.setenv("TRAILNET_STATE", str(tmp_path / "state"))
    monkeypatch.setenv("TRAILNET_GAMES", str(games))
    static = tmp_path / "static"
    (static / "assets").mkdir(parents=True)
    (static / "index.html").write_text("<title>TrailNet</title>")
    monkeypatch.setenv("TRAILNET_STATIC", str(static))
    config = Config.load()
    migrate(config.db)
    return config
