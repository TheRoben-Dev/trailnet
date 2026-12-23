from __future__ import annotations

import asyncio
import copy
import re
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from fortnite_saved import CHANGED, inputs, part, player, raw

from trailnet.games import AccountError, Player, SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
upstream, dataset, account = (part(GAME, n) for n in ("upstream", "dataset", "account"))


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def saved() -> dict[str, Any]:
    return inputs(GAME)


def test_map(saved: dict[str, Any]) -> None:
    upstream.validate_map(saved["map"])
    files = GAME.server.build(saved, load)
    places = {p["name"]: p for p in files["map"]["places"]}
    assert len(places) == 44 and sum(not p["landmark"] for p in places.values()) == 15
    assert {"Infinity Vault 1", "Infinity Vault 6", "Infinite Ruins 8"} <= places.keys()
    # Where Epic prints these names on its own picture of 2048 pixels.
    for name, x, y in (("Signal Summit", 984, 268), ("Pitcher's Pit", 1116, 1302), ("Biters Bay", 412, 534), ("Bluebell Bluffs", 698, 1579)):
        assert abs(places[name]["x"] * 20.48 - x) < 8 and abs(places[name]["y"] * 20.48 - y) < 8, name
    assert files["map"]["picture"] == "map-20261218013017.png"


def test_a_place_beside_the_map_is_left_out(saved: dict[str, Any]) -> None:
    far = [*saved["map"]["places"], {"id": "far", "name": "Far", "x": 900000, "y": 0, "landmark": False}]
    assert "far" not in {p["id"] for p in dataset.placed(far, load("season")["map"])}


def test_shop(saved: dict[str, Any]) -> None:
    offers = saved["shop"]["offers"]
    upstream.validate_shop(saved["shop"])
    ids = [o["item"] for o in offers]
    assert len(ids) == len(set(ids)) and all(re.fullmatch(r"[a-z0-9_-]{1,105}", i) for i in ids)
    by = {o["name"]: o for o in offers}
    bundle = by["Nightmare Yule Bundle"]
    assert (bundle["kind"], bundle["price"], bundle["was"], bundle["section"]) == ("Bundle", 2100, 3200, "Winterfest")
    assert bundle["holds"] == ["Kane", "Sweet Spikes", "Cutiepie", "Candy Cleavers"]
    assert {"Outfit", "Emote", "Jam Track", "Bundle"} <= {o["kind"] for o in offers}
    assert all(o["price"] > 0 and o["name"] and (o["was"] is None or o["was"] > o["price"]) for o in offers)


def test_changed_sources_are_reported() -> None:
    data = raw()
    broken = copy.deepcopy(data["map"])
    broken["pois"][0].pop("location")
    with pytest.raises(SourceError):
        upstream.island(broken, CHANGED)
    shop = copy.deepcopy(data["shop"])
    for e in shop["entries"]:
        e.pop("finalPrice")
    with pytest.raises(SourceError):
        upstream.shop(shop)
    shop = copy.deepcopy(data["shop"])
    shop["entries"][0].pop("finalPrice")
    assert len(upstream.shop(shop)["offers"]) > 30


def test_fetching_the_map_names_the_picture_by_its_date() -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        if request.method == "HEAD":
            return httpx.Response(200, headers={"last-modified": "Fri, 18 Dec 2026 01:30:17 GMT"})
        return httpx.Response(200, json={"data": raw()["map"]})

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        value = upstream.fetch_map(client, None)
    assert value["picture"]["name"] == "map-20261218013017.png"


def test_builds_without_data_and_names_its_pictures(saved: dict[str, Any]) -> None:
    empty = GAME.server.build({}, load)
    assert empty["map"]["places"] == [] and empty["shop"] == {"date": None, "offers": []}
    names, files = GAME.server.assets(saved), GAME.server.build(saved, load)
    assert {o["image"] for o in files["shop"]["offers"] if o["image"]} <= names.keys() and files["map"]["picture"] in names
    assert all(url.startswith("https://fortnite-api.com/images/") for url in names.values())


def test_only_wishes_are_reminded_of(saved: dict[str, Any]) -> None:
    files = GAME.server.build(saved, load)
    first = files["shop"]["offers"][0]["item"]
    assert GAME.server.reminders(files, Player({}, files["progress"], {})) == []
    [one] = GAME.server.reminders(files, Player({f"wish/{first}": "x"}, files["progress"], {}))
    assert (one.kind, one.verb, one.at.year) == ("shop", "leaves the shop", 2099)


def ask(status: int, seen: list[httpx.Request] | None = None, value: Any = None) -> dict[str, Any]:
    def answer(request: httpx.Request) -> httpx.Response:
        if seen is not None:
            seen.append(request)
        return httpx.Response(status, json=value or {"data": player(str(request.url))})

    async def run() -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(answer)) as client:
            return (await account.lookup(client, "psn~Some One/é", "a-key")).data
    result: dict[str, Any] = asyncio.run(run())
    return result


def test_stats() -> None:
    seen: list[httpx.Request] = []
    data = ask(200, seen)
    assert data["stats"]["season"]["overall"] == {"matches": 40, "wins": 4, "kills": 90, "minutes": 600}
    assert "duo" not in data["stats"]["season"] and data["stats"]["lifetime"]["solo"]["matches"] == 1000
    assert data["level"] == 27 and "0" * 32 not in str(data)
    assert [r.headers["authorization"] for r in seen] == ["a-key"] * 2
    assert b"name=Some%20One%2F%C3%A9&accountType=psn" in seen[0].url.query


@pytest.mark.parametrize(("status", "code"), [(401, "bad_key"), (403, "private"), (404, "not_found"), (429, "rate_limited"), (500, "unavailable")])
def test_stats_that_fail(status: int, code: str) -> None:
    with pytest.raises(AccountError) as error:
        ask(status)
    assert error.value.code == code


def test_stats_in_a_new_form() -> None:
    with pytest.raises(AccountError) as error:
        ask(200, value={"data": {"stats": []}})
    assert error.value.code == "changed"


def test_content_fits_together() -> None:
    items = [i for g in load("checklist")["groups"] for i in g["items"]]
    assert len({i["id"] for i in items}) == len(items) and all(i["id"].startswith(load("season")["id"]) for i in items)
    assert all(i.get("places") or i["goal"] > 0 for i in items)
    assert len(load("achievements")["items"]) == 46


def test_news(saved: dict[str, Any]) -> None:
    """The most important first, and nothing that sells."""
    assert [i["title"] for i in GAME.server.build(saved, load)["news"]["items"]] == ["A New Era Begins Now", "The Hammer Is Down"]
    assert GAME.server.build({}, load)["news"] == {"date": None, "items": []}
    with pytest.raises(SourceError):
        upstream.news({"date": "2026-12-22T14:00:44Z", "motds": [{"title": "No text"}]})
