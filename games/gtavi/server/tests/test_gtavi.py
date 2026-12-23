from __future__ import annotations

import copy
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from gtavi_saved import inputs, locations, outlines, part

from trailnet.games import SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
leonida, dataset = (part(GAME, n) for n in ("leonida", "dataset"))


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def saved() -> dict[str, Any]:
    return inputs(GAME)


@pytest.fixture(scope="module")
def files(saved: dict[str, Any]) -> dict[str, Any]:
    return GAME.server.build(saved, load)


def test_markers(saved: dict[str, Any], files: dict[str, Any]) -> None:
    layers = saved["markers"]["layers"]
    leonida.validate_markers(saved["markers"])
    assert {n: len(layers[n]) for n in ("hoops", "banks", "payday", "dives", "drones", "base", "flamingos")} == {
        "hoops": 100, "banks": 22, "payday": 7, "dives": 33, "drones": 42, "base": 25, "flamingos": 126}
    # Together they're the 397 stunts the game counts.
    assert sum(len(layers[n]) for n in ("jumps", "bridges", "flights", "base")) == 397
    # Only names, kinds and places are kept, never what others wrote about them.
    assert all(p.keys() == {"id", "name", "x", "y"} for layer in layers.values() for p in layer)
    shown = {layer["id"]: layer for layer in files["map"]["layers"]}
    assert shown.keys() == leonida.LAYERS.keys()
    assert "name" not in shown["cards"]["points"][0] and shown["murals"]["points"][0]["name"] == "Privatized Pains Socialized Gains"


def test_a_spot_marked_twice_counts_once() -> None:
    spots = [{"id": "a", "x": 1, "y": 1}, {"id": "b", "x": 1.2, "y": 1.1}, {"id": "c", "x": 2, "y": 1}]
    assert [p["id"] for p in leonida.apart(spots)] == ["a", "c"]


def test_names_lose_what_the_layer_says() -> None:
    layer = {"name": "Stunt jumps", "strip": "\\s*Stunt Jump\\s*"}
    names = [dataset.named(layer, n) for n in ("Stunt Jump LTF Airfield", "Bonanza Harbor Stunt Jump", "Stunt Jump")]
    assert names == ["LTF Airfield", "Bonanza Harbor", "Stunt jumps"]
    assert dataset.named({"name": "Banks"}, "Fleeca") == "Fleeca"


def test_ground(saved: dict[str, Any]) -> None:
    ground = saved["ground"]
    assert ground["land"].startswith("M580 480l") and ground["land"].endswith("z")
    # Paths and tracks are left out, and only streets are drawn as streets.
    assert ground["streets"].count("M") == 1 and ground["roads"].count("M") == 6
    with pytest.raises(SourceError):
        leonida.validate_ground(ground)
    assert leonida.path([[(0, 0), (1, .01), (2, 0), (2, 2)]], .1) == "M0 0l2 0 0 2"
    assert leonida.path([[(5, 5), (5.01, 5)]], .1) == ""


@pytest.mark.parametrize("break_it", [lambda r: r[0].pop("kind"), lambda r: next(p for p in r if p["kind"] == "bank").update(x="far")])
def test_a_changed_source_is_reported(break_it: Any) -> None:
    data = locations()
    break_it(data)
    with pytest.raises(SourceError):
        leonida.markers({"locations": data})
    with pytest.raises(SourceError):
        leonida.ground({**outlines(), "rails": {}})


@pytest.mark.parametrize("break_it", [lambda p: p.pop(), lambda p: p[0].update(x=9999), lambda p: p[0].update(id=p[1]["id"]), lambda p: p[0].update(id="a/b")])
def test_wrong_data_is_refused(saved: dict[str, Any], break_it: Any) -> None:
    data = copy.deepcopy(saved["markers"])
    break_it(data["layers"]["hoops"])
    with pytest.raises(SourceError):
        leonida.validate_markers(data)


def test_nothing_is_downloaded_twice() -> None:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.method)
        name = request.url.path.rsplit("/", 1)[1].removesuffix(".json")
        return httpx.Response(200, json=outlines()[name] if request.method == "GET" else None, headers={"etag": f'"{name}"'})

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        first = leonida.fetch_ground(client, None)
        assert asked.count("GET") == 3
        assert leonida.fetch_ground(client, first) is first and asked.count("GET") == 3


def test_content_fits_together(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    assert len(points) == len(files["progress"]["points"]) == 91 + 77
    layers = {layer["id"]: layer for layer in files["map"]["layers"]}
    assert {layer["group"] for layer in layers.values()} == {g["id"] for g in files["map"]["groups"]}
    goals = {i["id"]: i for g in files["checklist"]["groups"] for i in g["items"]}
    assert points.issuperset(x["req"] for x in [*layers.values(), *goals.values()] if "req" in x) and goals["story"]["point"] in points
    for goal in goals.values():
        shown = [*goal.get("layers", []), *([goal["map"]] if "map" in goal else [])]
        # What can be counted on the map has to be enough for the goal, and is hidden no longer than the goal is.
        assert all(layers[name].get("req") == goal.get("req") for name in shown)
        assert "layers" not in goal or sum(len(layers[name]["points"]) for name in goal["layers"]) >= goal["goal"]


def test_trophies(files: dict[str, Any]) -> None:
    items = files["achievements"]["items"]
    assert len(items) == len({i["name"] for i in items}) == 55 and sum(1 for i in items if i.get("secret")) == 28
    # A name that gives something away is always one the game hides too.
    assert all(i.get("secret") for i in items if "req" in i)


def test_updates_are_newest_first(files: dict[str, Any]) -> None:
    items = files["updates"]["items"]
    assert [i["at"] for i in items] == sorted((i["at"] for i in items), reverse=True)
    assert all(i["url"].startswith("https://support.rockstargames.com/") for i in items)


def test_missions_follow_each_other(files: dict[str, Any]) -> None:
    main = [p for p in files["progress"]["points"] if p["kind"] == "main"]
    assert [p["requires"] for p in main] == [[], *([p["id"]] for p in main[:-1])]
    by_id = {p["id"]: p for p in files["progress"]["points"]}
    assert all(by_id[r]["order"] < p["order"] or by_id[r]["kind"] == "side" for p in by_id.values() for r in p["requires"])


def test_it_builds_without_synced_data() -> None:
    empty = GAME.server.build({}, load)
    assert empty["map"]["land"] == "" and all(layer["points"] == [] for layer in empty["map"]["layers"])
