from __future__ import annotations

import asyncio
import copy
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from rdr2_saved import HERE, inputs, part, raw

from trailnet.games import AccountError, SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
dataset, steam, wild = (part(GAME, n) for n in ("dataset", "steam", "wild"))
STEAM = (HERE / "steam-made-up.xml").read_text("utf-8")


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def saved() -> dict[str, Any]:
    return inputs(GAME)


@pytest.fixture(scope="module")
def files(saved: dict[str, Any]) -> dict[str, Any]:
    return GAME.server.build(saved, load)


def test_markers(saved: dict[str, Any]) -> None:
    layers = saved["markers"]["layers"]
    wild.validate_markers(saved["markers"])
    assert {n: len(layers[n]["points"]) for n in ("bones", "dreamcatchers", "carvings", "graves", "legends", "legend-fish")} == {
        "bones": 30, "dreamcatchers": 20, "carvings": 10, "graves": 9, "legends": 16, "legend-fish": 15}
    assert layers["bones"]["points"][0] == {"id": "1", "x": 116.97, "y": 63.84, "name": "Heartlands Oil Field"}
    assert sum(1 for name in layers if name.startswith("orchid-")) == 13 and layers["orchid-queens"]["name"] == "Queen's Orchid"
    for layer in layers.values():
        ids = [p["id"] for p in layer["points"]]
        assert len(ids) == len(set(ids))


def test_a_marker_without_a_number_is_named_after_its_place() -> None:
    first, second = wild.place([{"x": -10, "y": 20.04}, {"x": -10, "y": 20.04}])
    assert (first["id"], second["id"]) == ("200-100", "200-100b")


def test_wildlife(saved: dict[str, Any], files: dict[str, Any]) -> None:
    wild.validate_wildlife(saved["wildlife"])
    names = {s["name"] for s in files["wildlife"]["species"]}
    assert {"Raccoon", "Bear (Grizzly)", "Lake Sturgeon", "Common Bulrush"} <= names
    # Guarma and the land outside the playable map are left out.
    area = load("ground")["area"]
    assert all(dataset.reachable(area, c) for s in files["wildlife"]["species"] for c in s["cells"])
    assert not dataset.reachable(area, (143 * 176 + 175) * 4)


def test_squares_count_how_often() -> None:
    points = [{"x": -1.5, "y": 2.5}] * 10 + [{"x": -1.5, "y": 3.5}] * 2 + [{"x": -1.5, "y": 4.5}, {"x": -171, "y": 4}]
    assert wild.cells(points) == [(176 + 2) * 4 + 3, (176 + 3) * 4 + 2, (176 + 4) * 4 + 1]


@pytest.mark.parametrize("break_it", [lambda r: r["collectibles"][0].pop("locations"), lambda r: r.pop("text")])
def test_a_changed_source_is_reported(break_it: Any) -> None:
    data = copy.deepcopy(raw())
    break_it(data)
    with pytest.raises(SourceError):
        wild.markers(data)


def test_too_little_data_is_refused(saved: dict[str, Any]) -> None:
    data = copy.deepcopy(saved["markers"])
    data["layers"]["bones"]["points"].pop()
    with pytest.raises(SourceError):
        wild.validate_markers(data)


def test_nothing_is_downloaded_twice() -> None:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.method)
        name = request.url.path.rsplit("/", 1)[1]
        part_of = {"singleplayer.json": "collectibles", "discoverables.json": "sights", "en.json": "text"}[name]
        return httpx.Response(200, json=raw()[part_of] if request.method == "GET" else None, headers={"etag": f'"{name}"'})

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        first = wild.fetch_markers(client, None)
        assert asked.count("GET") == 3
        assert wild.fetch_markers(client, first) is first and asked.count("GET") == 3


def test_content_fits_together(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    assert len(points) == len(files["progress"]["points"]) == 123
    layers = {layer["id"]: layer for layer in files["map"]["layers"]}
    assert all(layer["points"] and not layer["name"].startswith("orchid-") for layer in layers.values())
    goals = {i["id"]: i for g in files["checklist"]["groups"] for i in g["items"]}
    reqs = [files["map"]["late"]["req"], *(x["req"] for x in [*layers.values(), *files["map"]["places"], *goals.values()] if "req" in x)]
    assert points.issuperset(reqs) and points.issuperset(files["steam"]["story"].values()) and goals.keys() >= set(files["steam"]["checklist"].values())
    assert all(i["layer"] in layers for i in goals.values() if "layer" in i) and all(i["point"] in points for i in goals.values() if "point" in i)
    # Every name in the content belongs to a marker, so a renamed one doesn't go unnoticed.
    for layer in load("map")["layers"]:
        assert layer.get("names", {}).keys() <= {p["id"] for p in layers[layer["id"]]["points"]}


def test_it_builds_without_synced_data() -> None:
    empty = GAME.server.build({}, load)
    assert empty["wildlife"]["species"] == [] and all(layer["points"] == [] for layer in empty["map"]["layers"])


def test_missions_follow_each_other(files: dict[str, Any]) -> None:
    main = [p for p in files["progress"]["points"] if p["kind"] == "main"]
    assert [p["requires"] for p in main] == [[], *([p["id"]] for p in main[:-1])]
    by_id = {p["id"]: p for p in files["progress"]["points"]}
    assert all(by_id[r]["order"] < p["order"] or by_id[r]["kind"] == "side" for p in by_id.values() for r in p["requires"])


def test_steam_achievements() -> None:
    data = steam.read(STEAM)
    assert data["achievements"]["achievement1"] == "2023-11-15" and "achievement6" not in data["achievements"]
    assert "made-up" not in str(data) and "7656" not in str(data)


@pytest.mark.parametrize(("text", "code"), [
    ('<?xml version="1.0"?><response><error><![CDATA[The specified profile could not be found.]]></error></response>', "not_found"),
    ("<playerstats><error>This profile is private.</error></playerstats>", "private"),
    ("<!DOCTYPE html><html><body>Sign in</body></html>", "unavailable"),
    ("<html><body>Sign in<br></body></html>", "private"),
    ('<!DOCTYPE x [<!ENTITY a "b">]><playerstats>&a;</playerstats>', "unavailable"),
])
def test_steam_refusals(text: str, code: str) -> None:
    with pytest.raises(AccountError) as error:
        steam.read(text)
    assert error.value.code == code


def test_steam_addresses_and_failures() -> None:
    assert steam.address("76561190000000000") == "https://steamcommunity.com/profiles/76561190000000000/stats/1174180/"
    assert steam.address("made-up") == "https://steamcommunity.com/id/made-up/stats/1174180/"

    async def ask(status: int, text: str = "") -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(status, text=text))) as client:
            return await steam.lookup(client, "made-up")

    for status, code in ((429, "rate_limited"), (503, "unavailable")):
        with pytest.raises(AccountError) as error:
            asyncio.run(ask(status))
        assert error.value.code == code
    assert asyncio.run(ask(200, STEAM)).data["source"]["label"] == "Steam"
