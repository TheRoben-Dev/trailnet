from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from skyrim_saved import inputs, part

from trailnet.games import SourceError, load_game
from trailnet.lore import compile_lore

GAME = load_game(Path(__file__).parents[2])
books, places, alchemy, wiki = (part(GAME, n) for n in ("books", "places", "alchemy", "wiki"))


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def files() -> dict[str, Any]:
    built: dict[str, Any] = GAME.server.build(inputs(GAME), load)
    return built


def points(files: dict[str, Any]) -> set[str]:
    return {p["id"] for p in files["progress"]["points"]}


def test_every_kind_of_place_on_the_wiki_has_a_layer(files: dict[str, Any]) -> None:
    layers, skip = files["map"]["layers"], set(load("map")["skip"])
    shown = [p["id"] for layer in layers for p in layer["points"]]
    assert len(shown) == len(set(shown)) == len([p for p in inputs(GAME)["places"]["places"] if p["name"] not in skip])
    assert all(layer["points"] for layer in layers)
    assert {"Whiterun", "Solitude"} <= {p["name"] for p in files["map"]["places"]}


def test_ids_are_unique_and_safe_in_an_address(files: dict[str, Any]) -> None:
    ingredients = [i["id"] for i in files["alchemy"]["ingredients"]]
    goals = [g["id"] for group in files["checklist"]["groups"] for g in group["items"]]
    for ids in (ingredients, goals, [p["id"] for p in files["progress"]["points"]]):
        assert len(ids) == len(set(ids)) and all(re.fullmatch(r"[a-z0-9-]+", i) for i in ids)


def test_what_the_content_points_to_exists(files: dict[str, Any]) -> None:
    known, on = points(files), {p["id"] for layer in files["map"]["layers"] for p in layer["points"]}
    goals = [g for group in files["checklist"]["groups"] for g in group["items"]]
    assert {g["at"] for g in goals if "at" in g} <= on
    assert {g[k] for g in goals for k in ("req", "quest") if k in g} <= known
    listed = files["achievements"]["items"]
    assert len(listed) == 75 and {a["req"] for a in listed if "req" in a} <= known
    assert set(files["steam"]["story"]) <= {a["id"] for a in listed} and set(files["steam"]["story"].values()) <= known
    assert all(set(p["requires"]) <= known for p in files["progress"]["points"])


def test_it_works_before_the_first_sync() -> None:
    built = GAME.server.build({}, load)
    assert (built["alchemy"]["ingredients"], built["news"], built["entries"]) == ([], [], []) and built["progress"]["points"]


def test_news_says_what_was_added(files: dict[str, Any]) -> None:
    new, known = files["news"]
    assert new["added"] == [] and new["title"].endswith("(made up)")
    assert known["title"] == "Update 1.7.99" and known["added"]


def test_lore(files: dict[str, Any]) -> None:
    shelves, texts, problems = compile_lore(GAME.content / "lore", points(files), None, files["entries"])
    rules = [r for listed in load("entries").values() for r in listed]
    assert problems == [] and len(shelves["entries"]) == len(rules)
    assert {e["topic"] for e in shelves["entries"]} == {s["id"] for s in shelves["shelves"]}
    by_title = {e["title"]: e for e in shelves["entries"]}
    # The book is open from the start, and only what names a dragon from later waits.
    named = by_title["There Be Dragons"]
    assert "req" not in named and '"gate"' in json.dumps(texts[named["id"]])
    assert by_title["Kodlak's Journal"]["req"] == "co5"
    assert set(load("spoilers").values()) | {r["req"] for r in rules if "req" in r} <= points(files)


PAGE = """{{Book
|title = Made-up Tales
}}
'''''Made-up Tales''''' is a [[book]].

==Locations==
*[[Somewhere]]

==Contents==
<poem>First line,
second [[Line (Poem)|line]].

New verse{{DLC ID|x}}</poem>
===Chapter {{sic|won|one}}===
Joined
by the ''wiki''.<ref>A note</ref>
* A point
[[File:A.png|thumb|With a [[link]]]]
Broken [[link
----
The end.
(Next: [[Another]])

==Trivia==
Not in the book.
"""


def test_a_book_is_read_out_of_its_page() -> None:
    assert books.contents(PAGE) == (
        "First line,\nsecond line.\n\nNew verse\n\n<b>Chapter won</b>\n\nJoined by the <i>wiki</i>.\n\n• A point\n\nBroken link\n\nThe end.")
    assert books.contents("A page without one") == ""


def test_books_are_only_downloaded_again_when_a_page_changed() -> None:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.params["rvprop"])
        return httpx.Response(200, json={"query": {"pages": [{"title": "Made-up Tales", "revisions": [{"revid": 5, "slots": {"main": {"content": PAGE}}}]}]}})

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        first = books.fetch(client, None)
        assert list(first["books"]) == ["Made-up Tales"] and books.fetch(client, first) is first and asked == ["ids", "content", "ids"]
        books.fetch(client, {**first, "versions": {}})
        assert asked[3:] == ["ids", "content"]
    with pytest.raises(SourceError):
        books.validate(first)


def test_an_answer_in_parts_is_put_together() -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        more = "next" not in request.url.params
        page = {"title": "A" if more else "B", "revisions": [{"slots": {"main": {"content": "text"}}}]}
        return httpx.Response(200, json={"query": {"pages": [page]}, **({"continue": {"next": "1"}} if more else {})})

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        assert wiki.texts(client) == {"A": "text", "B": "text"}
    with httpx.Client(transport=httpx.MockTransport(lambda _: httpx.Response(200, json={"error": "gone"}))) as client, pytest.raises(SourceError):
        wiki.texts(client)


def crop(places_on_it: str) -> str:
    return "|cropbSize = 320\n|cropoTop = 40\n|cropoLeft = 80\n" + places_on_it


def marker(n: int, name: str, top: int, left: int) -> str:
    return (f"|overlay{n} = {name}\n|overlay{n}top = {{{{MapRatio|{top}|x}}}}\n|overlay{n}left = {{{{MapRatio|{left}|x}}}}\n"
            f"|overlay{n}popup = popupimage = Cave.svg\n popupimagewidth = 20\n")


def test_two_maps_with_the_same_place_give_it_once() -> None:
    page = crop(marker(1, "Made-up_Cave", 30, 10) + marker(2, "Other Cave", 100, 100))
    found = places.places({"Template:Skyrim Map/East": page, "Template:Skyrim Map/West": crop(marker(1, "Made-up Cave", 30, 10))})["places"]
    assert [(p["id"], p["icon"], p["x"], p["y"]) for p in found] == [("made-up-cave", "Cave.svg", 50, 40), ("other-cave", "Cave.svg", 95, 75)]
    with pytest.raises(SourceError):
        places.validate({"places": found})
    with pytest.raises(SourceError):
        places.places({"Template:Skyrim Map/East": "a new form"})


def test_an_ingredient_needs_all_four_effects() -> None:
    page = "{{Ingredient\n|name = Made-up Root\n|effect1 = [[A]]\n|effect2 = B\n|effect3 = [[C (Skyrim)|C]]\n|effect4 = D\n|value = 7\n}}"
    found = alchemy.ingredients({"Dawnguard: Ingredients": {"Made-up Root": page, "Half": page.replace("|effect4 = D\n", "")}})
    assert found == [{"id": "made-up-root", "name": "Made-up Root", "from": "Dawnguard", "effects": ["A", "B", "C", "D"], "value": 7}]
    with pytest.raises(SourceError):
        alchemy.validate({"ingredients": found})
