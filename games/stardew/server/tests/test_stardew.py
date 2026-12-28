from __future__ import annotations

import base64
import hashlib
import io
import json
import re
import sys
import tarfile
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from stardew_saved import inputs, part, raw

from trailnet.games import SourceError, load_game
from trailnet.lore import compile_lore

GAME = load_game(Path(__file__).parents[2])
upstream, dataset = part(GAME, "upstream"), part(GAME, "dataset")


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def files() -> dict[str, Any]:
    built: dict[str, Any] = GAME.server.build(inputs(GAME), load)
    return built


def named(files: dict[str, Any]) -> dict[str, Any]:
    return {t["name"]: t for t in files["valley"]["things"]}


def reqs(node: Any) -> set[str]:
    """Every progress point anything waits for, wherever it stands."""
    if isinstance(node, dict):
        return set().union(*(points(v) if k == "req" else reqs(v) for k, v in node.items()), set())
    if isinstance(node, list):
        # A text with a rule of its own is a pair.
        gated = len(node) == 2 and isinstance(node[0], str) and (isinstance(node[1], dict) or re.fullmatch(r"[sw]\d\d", str(node[1])))
        return (points(node[1]) if gated else set()).union(*(reqs(v) for v in node))
    return set()


def points(req: Any) -> set[str]:
    return {req} if isinstance(req, str) else set().union(*(points(r) for r in next(iter(req.values()))))


def test_a_thing_says_where_it_comes_from(files: dict[str, Any]) -> None:
    things = named(files)
    parsnip = things["Parsnip"]
    assert (parsnip["group"], parsnip["code"], parsnip["price"], parsnip["seasons"]) == ("ship", "24", 35, ["spring"])
    assert parsnip["where"] == [["Grown from Parsnip Seeds, sold at Pierre's (20 g) or JojaMart (25 g)"]]
    assert things["Farm Computer"]["where"][0][0].startswith("An order on the town's board: ")
    assert things["Grass Starter"]["where"] == [["Sold by Pierre"]]
    assert things["Cask"]["where"] == [["With the cellar, the last change to your house"]]
    assert things["Salmon Dinner"]["where"] == [["Gus sends it at 3 hearts"]] and things["Salmon Dinner"]["needs"]


def test_ids_and_pictures_give_nothing_away(files: dict[str, Any]) -> None:
    things = files["valley"]["things"]
    assert len({t["id"] for t in things}) == len(things) and all(re.fullmatch(r"[0-9a-f]{8}", t["id"]) for t in things)
    assets = GAME.server.assets(inputs(GAME))
    pictures = {x["image"] for name in ("things", "people", "crops") for x in files["valley"][name]}
    assert pictures | {"cover.jpg"} == {*assets}
    assert all(re.fullmatch(r"[0-9a-f]{8}\.\w+", p) for p in pictures) and all(url.startswith("https://") and " " not in url for url in assets.values())


def test_what_gives_the_island_away_waits(files: dict[str, Any]) -> None:
    things = named(files)
    assert things["Poi"]["req"] == "s07" and things["Hopper"]["req"] == {"all": ["s09", "w02"]} and things["Mini-Forge"]["req"]
    # A fish of the sea is open from the start, and only its second home isn't.
    assert "req" not in things["Pufferfish"] and things["Pufferfish"]["where"] == [["Ocean"], ["Ginger Island", "s07"]]
    waiting = {p["name"]: p.get("req") for p in files["valley"]["people"]}
    assert (waiting["Leo"], waiting["Krobus"], waiting["Kent"], waiting["Haley"]) == ("s07", "w01", "s11", None)


def test_every_rule_names_a_point_that_exists(files: dict[str, Any]) -> None:
    known = {p["id"] for p in files["progress"]["points"]}
    assert reqs({k: v for k, v in files.items() if k not in ("progress", "entries")}) <= known
    assert all(set(p["requires"]) <= known for p in files["progress"]["points"])


def test_perfection_adds_up() -> None:
    rules = load("game")
    assert sum(p["weight"] for p in rules["perfection"]) == 100
    assert {*rules["slayer"]} == {g["id"] for g in raw()["monster-slayer-goals"]}


def test_crops_count_only_what_grows_outdoors_by_the_day(files: dict[str, Any]) -> None:
    crops = {c["name"]: c for c in files["valley"]["crops"]}
    assert (crops["Parsnip"]["days"], crops["Parsnip"]["seed"], crops["Parsnip"]["shop"], crops["Parsnip"]["again"]) == (4, 20, "Pierre's", 0)
    assert (crops["Garlic"]["opens"], crops["Rhubarb"]["opens"], "opens" in crops["Parsnip"]) == (["from year 2", "s11"], ["once the bus runs", "s03"], False)
    # The package has a price for it, but Pierre doesn't have it.
    assert (crops["Broccoli"]["seed"], named(files)["Broccoli"]["where"]) == (None, [["Grown from Broccoli Seeds"]])
    assert named(files)["Garlic"]["where"] == [["Grown from Garlic Seeds, sold at Pierre's (40 g) or JojaMart (50 g) from year 2"]]
    assert "Tea Leaves" not in crops and all(c["seasons"] for c in crops.values())


def test_it_works_before_the_first_sync() -> None:
    built = GAME.server.build({}, load)
    assert (built["valley"]["things"], built["news"], built["entries"]) == ([], [], []) and built["progress"]["points"]
    assert {*GAME.server.assets({})} == {"cover.jpg"}


def test_a_package_that_changed_shape_is_refused() -> None:
    good = inputs(GAME)["valley"]
    with pytest.raises(SourceError):
        upstream.validate(good)  # Far fewer than there should be.
    with pytest.raises(SourceError):
        upstream.validate({**good, "files": {**good["files"], "collections": []}})
    with pytest.raises(SourceError):
        GAME.server.build({"valley": {**good, "files": {**good["files"], "villagers": [{"name": "Nobody"}]}}}, load)


def package(files: dict[str, Any]) -> bytes:
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz") as tar:
        for name, value in files.items():
            body = json.dumps(value).encode()
            info = tarfile.TarInfo(f"package/data/{name}.json")
            info.size = len(body)
            tar.addfile(info, io.BytesIO(body))
    return out.getvalue()


def test_the_package_is_checked_and_only_fetched_when_it_is_new() -> None:
    archive, asked = package(raw()), []
    state = {"integrity": f"sha512-{base64.b64encode(hashlib.sha512(archive).digest()).decode()}", "tarball": f"{upstream.NPM}/x.tgz"}

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.path)
        return httpx.Response(200, json={"version": "9.9.9", "dist": state}) if request.url.path.endswith("latest") else httpx.Response(200, content=archive)

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        first = upstream.fetch(client, None)
        assert first["version"] == "9.9.9" and {*first["files"]} == {*upstream.FILES}
        assert upstream.fetch(client, first) is first and len(asked) == 3
        for wrong in ({"integrity": "sha512-AAAA"}, {"tarball": "https://example.org/x.tgz"}):
            state.update(wrong)
            with pytest.raises(SourceError):
                upstream.fetch(client, None)
    with pytest.raises(SourceError):
        upstream.unpack(package({"fish": []}))


def test_news_says_what_was_added(files: dict[str, Any]) -> None:
    new, small, large = files["news"]
    assert (new["title"], new["added"]) == ("Update 1.9.9", [])
    assert (small["title"], large["title"]) == ("Update 1.6.15", "Update 1.6.9") and small["added"] and large["added"]


def test_lore(files: dict[str, Any]) -> None:
    known = {p["id"] for p in files["progress"]["points"]}
    shelves, texts, problems = compile_lore(GAME.content / "lore", known, None, files["entries"])
    assert problems == [] and len(shelves["entries"]) == len(load("entries"))
    assert {e["topic"] for e in shelves["entries"]} == {s["id"] for s in shelves["shelves"]}
    animals = next(e for e in shelves["entries"] if e["title"] == "Animals")
    # The book is open, but the word it says about somebody from later isn't.
    assert "req" not in animals and '"req": "w01"' in json.dumps(texts[animals["id"]])
    assert len(texts[shelves["entries"][0]["id"]]) == 2, "a new day of a diary starts a paragraph"


def test_notes_that_are_only_a_picture_are_left_out() -> None:
    rule = {"id": "x", "shelf": "notes", "title": "x", "about": "x", "from": "note", "of": [11]}
    assert dataset.entries(raw(), [rule], dataset.Terms({})) == []
