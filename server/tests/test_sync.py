from __future__ import annotations

import gzip
import os
import time
from dataclasses import replace
from pathlib import Path
from typing import Any

import httpx
import pytest

from trailnet import sync
from trailnet.config import Config
from trailnet.files import read_json
from trailnet.games import Game, Source, load_games
from trailnet.sync import _prune_assets, publish, published_root, sync_game


def published(config: Config, name: str) -> Any:
    root = published_root(config.data)
    entry = read_json(root / "index.json")["games"]["lanternfall"]
    return read_json(root / "lanternfall" / entry["version"] / f"{name}.json")


def with_source(config: Config, results: list[Any]) -> Game:
    def fetch(_: httpx.Client, __: Any) -> dict[str, Any]:
        value = results.pop(0)
        if isinstance(value, Exception):
            raise value
        return dict(value)

    def validate(data: dict[str, Any]) -> None:
        if "ok" not in data:
            raise ValueError("no ok")

    game = load_games(config.games)[0]
    return replace(game, server=replace(game.server, sources=[Source("s", "S", "https://s.example", "MIT", fetch, validate)]))


def test_bad_data_never_replaces_good_data(config: Config) -> None:
    game = with_source(config, [{"ok": 1}, {"broken": 1}, httpx.ConnectError("down"), {"ok": 2}])
    saved = config.data / "sources/lanternfall/s.json"
    with httpx.Client() as client:
        assert sync_game(config, game, client)
        assert not sync_game(config, game, client)
        status = read_json(saved.with_name("status.json"))["s"]
        assert status["ok"] is False and "no ok" in status["error"] and status["syncedAt"]
        assert read_json(saved) == {"ok": 1}
        assert not sync_game(config, game, client)
        assert read_json(saved) == {"ok": 1}
        assert sync_game(config, game, client)
        assert read_json(saved) == {"ok": 2}


def test_the_data_does_not_wait_for_the_images(config: Config, monkeypatch: pytest.MonkeyPatch) -> None:
    ready: list[bool] = []
    monkeypatch.setattr(sync, "load_games", lambda _: [with_source(config, [{"ok": 1}])])
    monkeypatch.setattr(sync, "sync_assets", lambda *_: ready.append(bool(published(config, "progress"))))
    assert sync.run(config)
    assert ready == [True]


def test_a_source_that_was_never_tried_has_not_failed(config: Config) -> None:
    assert publish(config, [with_source(config, [])])
    [source] = read_json(published_root(config.data) / "index.json")["games"]["lanternfall"]["sources"]
    assert source["ok"] is False and source["error"] is None and "checkedAt" not in source


def test_publish_keeps_the_last_good_version_when_a_module_breaks(config: Config) -> None:
    assert publish(config)
    index = read_json(published_root(config.data) / "index.json")
    game = load_games(config.games)[0]

    def broken(*_: Any) -> dict[str, Any]:
        raise RuntimeError("bug")

    assert not publish(config, [replace(game, server=replace(game.server, build=broken))])
    after = read_json(published_root(config.data) / "index.json")
    assert after["games"]["lanternfall"]["version"] == index["games"]["lanternfall"]["version"]
    assert "bug" in after["games"]["lanternfall"]["error"]


def test_one_broken_module_does_not_affect_another(config: Config) -> None:
    bad = config.games / "broken"
    (bad / "server").mkdir(parents=True)
    (bad / "game.json").write_text('{"id": "broken", "name": "Broken", "capabilities": []}')
    (bad / "server/__init__.py").write_text("raise RuntimeError('import failed')")
    assert [g.id for g in load_games(config.games)] == ["lanternfall"]
    assert publish(config)
    assert published(config, "progress")["points"]


def test_the_games_own_texts_are_kept_apart(config: Config) -> None:
    def index() -> Any:
        return read_json(published_root(config.data) / "index.json")["games"]["lanternfall"]

    publish(config)
    old, root = index(), published_root(config.data) / "lanternfall"
    entries = published(config, "lore")["entries"]
    assert "ZQENTRYBODY" not in str(entries) and "texts" not in old["files"]
    packed = (root / old["texts"] / "texts.json.gz").read_bytes()
    assert gzip.decompress(packed) == (root / old["texts"] / "texts.json").read_bytes() and b"ZQENTRYBODY" in gzip.decompress(packed)
    # A change that isn't in the texts doesn't make every device load them again.
    (config.overrides / "lanternfall").mkdir(parents=True)
    (config.overrides / "lanternfall/world.yaml").write_text("keepers: [{id: k9, name: Local, craft: Tin}]")
    publish(config)
    assert index()["version"] != old["version"] and index()["texts"] == old["texts"]
    assert (root / old["texts"] / "texts.json").is_file()


def test_same_input_gives_the_same_version(config: Config) -> None:
    publish(config)
    first = read_json(published_root(config.data) / "index.json")["games"]["lanternfall"]["version"]
    publish(config)
    assert read_json(published_root(config.data) / "index.json")["games"]["lanternfall"]["version"] == first


@pytest.mark.parametrize(("text", "used"), [("keepers: [{id: k9, name: Local, craft: Tin}]", "local"), ("- not a mapping", "invalid"), ("{", "invalid")])
def test_a_local_file_wins_and_is_labelled(config: Config, text: str, used: str) -> None:
    local: Path = config.overrides / "lanternfall/world.yaml"
    local.parent.mkdir(parents=True)
    local.write_text(text)
    assert publish(config)
    assert published(config, "overrides") == {"world": used}
    keepers = published(config, "keepers")
    if used == "local":
        assert keepers == [{"id": "k9", "name": "Local", "craft": "Tin", "local": True}]
    else:
        assert keepers[0]["name"] == "Osk"


def test_images_nobody_names_are_deleted_after_a_while(tmp_path: Path) -> None:
    for name, days in (("shop/new.png", 30), ("shop/old.png", 30), ("shop/recent.png", 3)):
        path = tmp_path / name
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(b"x")
        os.utime(path, (time.time() - days * 86400,) * 2)
    _prune_assets(tmp_path, {"shop/new.png"})
    assert {p.name for p in tmp_path.rglob("*.png")} == {"new.png", "recent.png"}
