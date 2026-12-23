from __future__ import annotations

import base64
import copy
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

from nms_saved import inputs, part, raw

from trailnet import achievements
from trailnet.games import SourceError, load_game
from trailnet.lore import compile_lore, leaves

GAME = load_game(Path(__file__).parents[2])
upstream, dataset = part(GAME, "upstream"), part(GAME, "dataset")


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def saved() -> dict[str, Any]:
    return inputs(GAME)


@pytest.fixture(scope="module")
def files(saved: dict[str, Any]) -> dict[str, Any]:
    built: dict[str, Any] = GAME.server.build(saved, load)
    return built


def by_name(files: dict[str, Any]) -> dict[str, Any]:
    return {i["name"]: i for i in files["things"]["items"]}


def ways(files: dict[str, Any], name: str) -> list[tuple[str, int, dict[str, int]]]:
    """Each way to make a thing, with names instead of ids."""
    names = {i["id"]: i["name"] for i in files["things"]["items"]}
    return [(w["how"], w["n"], {names[i]: n for i, n in w["from"]}) for w in files["things"]["ways"] if names[w["out"]] == name]


def test_both_sources_make_one_catalogue(files: dict[str, Any]) -> None:
    items = by_name(files)
    assert len(items) == len(files["things"]["items"]) == len({i["id"] for i in files["things"]["items"]})
    assert all(re.fullmatch(r"[0-9a-f]{8}", i["id"]) for i in items.values())
    gold = items["Gold"]
    # The picture and the symbol are from one source, and the game's own name for it from the other.
    assert (gold["symbol"], gold["codes"], gold["group"], bool(gold["image"])) == ("Au", ["ASTEROID2"], "material", True)
    assert files["things"]["version"] == "7.14"


def test_every_way_leads_to_things_in_the_list(files: dict[str, Any]) -> None:
    ids, listed = {i["id"] for i in files["things"]["items"]}, files["things"]["ways"]
    assert listed and all({w["out"], *(i for i, _ in w["from"])} <= ids and w["n"] > 0 and all(n > 0 for _, n in w["from"]) for w in listed)
    assert len({w["id"] for w in listed}) == len(listed) and {w["how"] for w in listed} == {"craft", "refine", "cook"}


def test_ways_to_make_a_thing(files: dict[str, Any]) -> None:
    # Antimatter and its housing, as every player knows it. Crafting comes first.
    assert ways(files, "Warp Cell")[0] == ("craft", 1, {"Antimatter": 1, "Antimatter Housing": 1})
    assert ("refine", 1, {"Carbon": 2}) in ways(files, "Condensed Carbon")
    assert ("refine", 1, {"Ferrite Dust": 1}) in ways(files, "Pure Ferrite")


def test_a_thing_isnt_made_from_as_much_of_itself() -> None:
    items = {n: {"name": n, "kind": "", "type": "Substance", "value": 1, "text": ""} for n in "AB"}
    made = [{"how": "refine", "out": "A", "n": n, "from": [["A", 2]], "time": 1, "name": ""} for n in (2, 3)]
    twice = {"how": "cook", "out": "B", "n": 1, "from": [["A", 1], ["A", 2]], "time": 1, "name": ""}
    _, found = dataset.catalogue({"items": items, "recipes": [*made, twice]}, {})
    assert [(w["n"], w["from"][0][1]) for w in found] == [(3, 2), (1, 3)]


def test_names_from_the_story_wait(files: dict[str, Any]) -> None:
    items = by_name(files)
    assert items["Captured Nanode"]["req"] == "a01" and items["Star Seed"]["req"] == "a02" and items["Soul Engine"]["req"] == "q06"
    assert "req" not in items["Gold"] and "req" not in items["Stasis Device"]
    keepsake = items["Made-up Keepsake"]
    assert "req" not in keepsake and keepsake["textReq"] == "s04"


def test_every_requirement_is_a_mission(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    found = [*load("spoilers").values(), *(n["req"] for n in files["news"] if "req" in n)]
    found += [i[k] for i in files["things"]["items"] for k in ("req", "textReq") if k in i]
    assert {leaf for r in found for leaf in leaves(r)} <= points
    assert all(set(p["requires"]) <= points - {p["id"]} for p in files["progress"]["points"])
    assert achievements.problems(files["achievements"], points) == [] and len(files["achievements"]["items"]) == 27


def test_lore(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    shelves, texts, problems = compile_lore(GAME.content / "lore", points, None, files["entries"])
    assert problems == [] and len(shelves["entries"]) == len(load("entries"))
    assert {e["topic"] for e in shelves["entries"]} == {s["id"] for s in shelves["shelves"]}
    entry = next(e for e in shelves["entries"] if e["title"] == "The First Spawn")
    said = json.dumps(texts[entry["id"]])
    # The sentence every plaque opens with is left out, and a name from the story hides its own plaque only.
    assert said.count("Made-up text") == 10 and "Made-up opening" not in said and "NEWLINE" not in said and "req" not in entry
    assert said.count('"q02"') == 1


def test_updates(files: dict[str, Any]) -> None:
    new, named, forsaken, cosmos = files["news"]
    assert (new["title"], new["added"]) == ("MADE-UP", []) and "req" not in new
    assert (named["title"], named["req"]) == ("Echoes of Telamon", "s04")
    assert forsaken["title"] == "Forsaken" and "Postal missions" in forsaken["added"] and cosmos["title"] == "Cosmos (7.0)"


def test_only_updates_are_in_the_feed() -> None:
    titles = ["Introducing...No Man's Sky BEACON", "Introducing...No Man's Sky for Mac",
              "A complete overhaul to space arrives in the form of No Man's Sky COSMOS (7.0)",
              "Limited Winter Edition Traveller and Gek Plushies Now Available", "Introducing Worlds Part I - the 5.0 update"]
    posts = [{"gid": str(n), "title": t, "date": 1_800_000_000 - n, "contents": ""} for n, t in enumerate(titles)]
    client = httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(200, json={"appnews": {"newsitems": posts}})))
    source = next(s for s in GAME.server.sources if s.name == "news")
    assert [n["id"] for n in source.fetch(client, None)["items"]] == ["0", "2", "4"]


def test_what_a_save_needs(files: dict[str, Any]) -> None:
    assert set(upstream.FIELDS) == set(files["save"]) and len(set(files["save"].values())) == len(upstream.FIELDS)
    with pytest.raises(SourceError, match="GalacticAddress"):
        upstream.validate_saves({"fields": {k: v for k, v in files["save"].items() if k != "GalacticAddress"}})


def test_it_builds_without_any_data() -> None:
    files = GAME.server.build({}, load)
    assert files["things"]["items"] == [] and files["glyphs"] == [] and files["save"] == {} and files["entries"] == [] and files["news"] == []


def test_pictures(saved: dict[str, Any], files: dict[str, Any]) -> None:
    wanted = GAME.server.assets(saved)
    assert wanted.pop("cover.jpg").startswith("https://shared.fastly.steamstatic.com/")
    assert {i["image"] for i in files["things"]["items"] if i["image"]} == set(wanted)
    assert all(re.fullmatch(r"[0-9a-f]{8}\.png", n) and u.startswith(upstream.PICTURES) and " " not in u for n, u in wanted.items())
    assert set(GAME.server.assets({})) == {"cover.jpg"}


@pytest.mark.parametrize("change", ["items", "recipes", "glyphs"])
def test_recipes_in_a_new_form_are_refused(change: str) -> None:
    tables = copy.deepcopy(raw()["tables"])
    tables[change] = {"a": {}} if change == "items" else [{}] if change == "recipes" else {}
    with pytest.raises(SourceError, match="new form"):
        upstream.recipes(tables)


def test_too_little_is_refused(saved: dict[str, Any]) -> None:
    with pytest.raises(SourceError, match=r"only \d+ items"):
        upstream.validate_recipes(saved["recipes"])
    with pytest.raises(SourceError, match="only"):
        upstream.validate_assistant(saved["assistant"])
    with pytest.raises(SourceError, match="new form"):
        upstream.assistant({**raw()["app"], "Products": [{}]})


def test_recipes_are_only_downloaded_when_the_game_changed() -> None:
    tables, asked = raw()["tables"], []

    def answer(request: httpx.Request) -> httpx.Response:
        name = request.url.path.rsplit("/", 1)[1].removesuffix(".json")
        asked.append(name)
        return httpx.Response(200, json=tables[name] if name in tables else {"game": {"version": "7.14", "build": "1"}, "extracted": "2026-11-17"})

    client = httpx.Client(transport=httpx.MockTransport(answer))
    first = upstream.fetch_recipes(client, None)
    assert first["version"] == "7.14" and asked == ["source", "items", "recipes", "glyphs"]
    assert upstream.fetch_recipes(client, first) is first and asked[4:] == ["source"]


def packed(files: dict[str, Any]) -> bytes:
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz") as tar:
        for name, value in files.items():
            info = tarfile.TarInfo(f"{upstream.FOLDER}/{name}.lang.json")
            info.size = len(body := json.dumps(value).encode())
            tar.addfile(info, io.BytesIO(body))
    return out.getvalue()


def test_the_package_must_be_whole() -> None:
    archive = packed(raw()["app"])
    dist = {"tarball": f"{upstream.NPM}/x/-/x.tgz", "integrity": "sha512-" + base64.b64encode(hashlib.sha512(archive).digest()).decode()}

    def answer(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=archive) if request.url.path.endswith(".tgz") else httpx.Response(200, json={"version": "2", "dist": dist})

    client = httpx.Client(transport=httpx.MockTransport(answer))
    first = upstream.fetch_assistant(client, None)
    assert first["version"] == "2" and len(first["things"]) > 80 and upstream.fetch_assistant(client, first) is first
    dist["integrity"] = "sha512-AAAA"
    with pytest.raises(SourceError, match="damaged"):
        upstream.fetch_assistant(client, None)
    dist["tarball"] = "https://example.com/x.tgz"
    with pytest.raises(SourceError, match="somewhere else"):
        upstream.fetch_assistant(client, None)
    with pytest.raises(SourceError, match="1 of 10"):
        upstream.unpack(packed({"Products": []}))
