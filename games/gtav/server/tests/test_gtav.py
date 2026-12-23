from __future__ import annotations

import copy
import json
import re
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from gtav_saved import cars, inputs, online_file, packed, pages, part, roads, story_files, tracks

from trailnet.games import SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
collectibles, ground, vehicles, lore, dataset = (part(GAME, n) for n in ("collectibles", "ground", "vehicles", "lore", "dataset"))


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def saved() -> dict[str, Any]:
    return inputs(GAME)


@pytest.fixture(scope="module")
def files(saved: dict[str, Any]) -> dict[str, Any]:
    return GAME.server.build(saved, load)


def test_collectibles(saved: dict[str, Any], files: dict[str, Any]) -> None:
    collectibles.validate_story(saved["story"])
    collectibles.validate_online(saved["online"])
    shown = {layer["id"]: layer for layer in files["map"]["layers"]}
    assert shown.keys() == saved["story"]["layers"].keys() | saved["online"]["layers"].keys()
    assert [p["id"] for p in shown["scraps"]["points"]] == [str(n) for n in range(1, 51)]
    # The two kinds of flight share the game's numbers.
    assert shown["knives"]["points"][0]["id"] == "20"


@pytest.mark.parametrize("break_it", [
    lambda f: f.update(places=f["places"].replace("LetterScraps", "Scraps")), lambda f: f.update(flights="UnderTheBridge,one,1,2,3"),
])
def test_a_changed_list_is_reported(break_it: Any) -> None:
    data = story_files(GAME)
    break_it(data)
    with pytest.raises(SourceError):
        collectibles.story(data)
    with pytest.raises(SourceError):
        collectibles.online(online_file(GAME).replace("GetFigures", "GetToys"))


@pytest.mark.parametrize("break_it", [lambda p: p.pop(), lambda p: p[0].update(x=9999), lambda p: p[0].update(id=p[1]["id"])])
def test_wrong_places_are_refused(saved: dict[str, Any], break_it: Any) -> None:
    data = copy.deepcopy(saved["story"])
    break_it(data["layers"]["jumps"])
    with pytest.raises(SourceError):
        collectibles.validate_story(data)


def test_ground(saved: dict[str, Any]) -> None:
    drawn = saved["ground"]
    # One coast, and the boat lane isn't a road.
    assert drawn["land"].count("M") == 1 and drawn["land"].endswith("z") and drawn["streets"].count("M") == 1 and drawn["rails"].count("M") == 1
    assert ground.spot(-4000, 8200) == (0, 0) and ground.spot(0, 0) == (200, 410)
    assert ground.path([[(0, 0), (1, .01), (2, 0), (2, 2)]], .1) == "M0 0l2 0 0 2"
    with pytest.raises(SourceError):
        ground.validate(drawn)
    with pytest.raises(SourceError):
        ground.network([{"Points": []}])
    with pytest.raises(SourceError):
        ground.ground(ground.network(roads()), [{"Points": []}])


def test_a_lane_for_boats_makes_a_bay() -> None:
    net = ground.network(roads())
    dry = [p for a, b in [*net["roads"], *net["streets"]] for p in (a, b)]
    bay = (338, 280)
    assert ground.within(bay, ground.outline(dry, [])[0])
    assert not ground.within(bay, ground.outline(dry, [p for w in net["water"] for p in w])[0])


def test_vehicles(files: dict[str, Any]) -> None:
    found = {v["id"]: v for v in files["garage"]["vehicles"]}
    assert found["truffade-adder"] == {"id": "truffade-adder", "name": "Adder", "maker": "Truffade", "kind": "Super", "seats": 2}
    assert found["taxi"]["maker"] == "" and len(found) == 74  # Nothing without a name, no trains and no trailers.
    with pytest.raises(SourceError):
        vehicles.validate({"vehicles": [*found.values()]})
    with pytest.raises(SourceError):
        vehicles.vehicles([{"Name": "adder"}])


def test_lore(saved: dict[str, Any], files: dict[str, Any]) -> None:
    lore.validate(saved["lore"])
    assert saved["lore"]["radio"]["7"] == "Bulletin number 7 says that the city is fine.\n\nMore of 7."
    assert saved["lore"]["letter"].startswith("Dear Somebody,\n\nI invented")
    assert saved["lore"]["posts"]["Lamar Davis"][0] == ("Lamar Davis", "Made-up post 1 by Lamar Davis")
    points = {p["id"] for p in files["progress"]["points"]}
    listed = files["entries"]
    text = json.dumps(listed)
    # A story after a mission nobody knows could be about anything, so it stays out.
    stories = [e for e in listed if e["topic"] == "web"]
    assert len(stories) == 21 and all(e["req"] in points for e in stories) and [e["req"] for e in stories] == sorted(e["req"] for e in stories)
    assert "Nothing happened in story 3." not in text
    assert all(e.get("req") for e in listed if e["title"] != "On the air: a quiet city")
    # One of the bulletins says which ending happened.
    gates = [b for e in listed for b in e["blocks"] if b["t"] == "gate"]
    assert any(b["req"] == "end3" and "Bulletin number 41 " in json.dumps(b) for b in gates)
    asked = {r for e in [*listed, *gates] if (r := e.get("req"))}
    assert all(r in points for r in asked if isinstance(r, str))


def test_nothing_is_downloaded_twice() -> None:
    asked: list[str] = []
    text, code = pages(GAME), story_files(GAME)
    bodies = {"Locations.cs": code["places"], "FeatData.cs": code["feats"], "CollectibleLocations.txt": code["flights"], "CollectList.cs": online_file(GAME),
              "nodes.zip": packed(roads()), "traintracks.json": json.dumps(tracks()), "vehicles.json": json.dumps(cars())}

    def answer(request: httpx.Request) -> httpx.Response:
        name = request.url.path.rsplit("/", 1)[1]
        query = request.url.params
        if name == "api.php":
            if query.get("list"):
                listed = [t for t in [*text, "Weazel News/Transcripts/GTA IV"] if t.startswith("Weazel News/")]
                return httpx.Response(200, json={"query": {"allpages": [{"title": t} for t in listed]}})
            asked.extend([name] if "content" in query["rvprop"] else [])
            return httpx.Response(200, json={"query": {"pages": [{"title": t, "revisions": [{"revid": 1, "slots": {"main": {"content": text[t]}}}]}
                                                                  for t in query["titles"].split("|")]}})
        asked.extend([name] if request.method == "GET" else [])
        return httpx.Response(200, content=bodies[name] if request.method == "GET" else None, headers={"etag": f'"{name}"'})

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        for fetch in (collectibles.fetch_story, collectibles.fetch_online, ground.fetch, vehicles.fetch, lore.fetch):
            first = fetch(client, None)
            count = len(asked)
            assert count and fetch(client, first) is first and len(asked) == count


def test_content_fits_together(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    assert len(points) == len(files["progress"]["points"])
    layers = {layer["id"]: layer for layer in files["map"]["layers"]}
    assert {layer["group"] for layer in layers.values()} == {g["id"] for g in files["map"]["groups"]}
    goals = [i for g in files["checklist"]["groups"] for i in g["items"]]
    assert len({g["id"] for g in goals}) == len(goals)
    assert points.issuperset(x["req"] for x in [*layers.values(), *goals] if "req" in x) and points.issuperset(p for g in goals for p in g.get("points", []))
    for goal in goals:
        # What can be counted on the map has to be enough for the goal, and is hidden no longer than the goal is.
        assert all(layers[name].get("req") in (None, goal.get("req")) for name in goal.get("layers", []))
        assert "layers" not in goal or sum(len(layers[name]["points"]) for name in goal["layers"]) >= goal["goal"]
    steam = files["steam"]
    known = {a["id"] for a in files["achievements"]["items"]}
    assert points.issuperset(steam["story"].values()) and layers.keys() >= {x for v in steam["checklist"].values() for x in v}
    assert known >= steam["story"].keys() | steam["checklist"].keys()


def test_achievements(files: dict[str, Any]) -> None:
    items = files["achievements"]["items"]
    assert len(items) == len({i["id"] for i in items}) == len({i["name"] for i in items}) == 77
    # Whatever names a mission waits for the one before it.
    titles = {p["title"]: p for p in files["progress"]["points"]}
    for item in items:
        named = re.search("“(.+)”", item["about"])
        if named:
            assert titles[named[1]]["requires"] in ([], [item["req"]])


def test_missions_follow_each_other(files: dict[str, Any]) -> None:
    by_id = {p["id"]: p for p in files["progress"]["points"]}
    main = [p for p in by_id.values() if p["kind"] == "main"]
    assert [p["requires"] for p in main] == [[], *([p["id"]] for p in main[:-1])]
    assert all(by_id[r]["order"] < p["order"] for p in by_id.values() for r in p["requires"])
    # The three endings stand side by side, and whatever comes after the story needs only one of them.
    assert [by_id[f"end{n}"]["requires"] for n in (1, 2, 3)] == [["c6m02"]] * 3 and by_id["f25"]["any"] and by_id["t25"]["requires"] == ["end2", "end3"]


def test_news(files: dict[str, Any]) -> None:
    first, second = files["news"]["items"]
    assert first["title"] == "Holidays in GTA Online" and first["added"] and second["title"] == "A New Made-Up Update" and second["added"] == []


def test_it_builds_without_synced_data() -> None:
    empty = GAME.server.build({}, load)
    assert empty["map"]["land"] == "" and empty["entries"] == [] and empty["garage"]["vehicles"] == []
    assert all(layer["points"] == [] for layer in empty["map"]["layers"])
