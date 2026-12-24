from __future__ import annotations

import asyncio
import copy
import json
import re
import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from destiny2_saved import KEY, NEWS, SHADOWKEEP, WITCH_QUEEN, inputs, milestones, part, player, raw, vendors

from trailnet import achievements
from trailnet.games import AccountError, SourceError, load_game
from trailnet.lore import compile_lore, leaves

GAME = load_game(Path(__file__).parents[2])
upstream, dataset, lore, live, account = (part(GAME, n) for n in ("upstream", "dataset", "lore", "live", "account"))
FORSAKEN = {"any": ["p4", "sk5"]}


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def saved() -> dict[str, Any]:
    return inputs(GAME)


@pytest.fixture(scope="module")
def files(saved: dict[str, Any]) -> dict[str, Any]:
    built: dict[str, Any] = GAME.server.build(saved, load)
    return built


# --- reading the tables -----------------------------------------------------


@pytest.mark.parametrize("size", [1, 7, 50, 10_000])
def test_a_large_table_is_read_in_pieces(size: int) -> None:
    table = {str(n): {"hash": n, "text": 'a "quote" {and} \\ ünï', "more": [{"x": n}]} for n in range(20)}
    text = json.dumps(table, ensure_ascii=False)
    chunks = [text[i:i + size] for i in range(0, len(text), size)]
    assert list(upstream.rows(iter(chunks))) == list(table.values())
    assert list(upstream.rows(iter(["{}"]))) == []


@pytest.mark.parametrize("text", ['{"1": {"hash": 1}, "2": {"ha', '{"1": {"hash": 1}', "<html>", ""])
def test_a_table_that_is_cut_off_is_an_error(text: str) -> None:
    with pytest.raises(SourceError):
        list(upstream.rows(iter([text])))


def bungie(asked: list[str], version: str = "2.0") -> httpx.MockTransport:
    names = ("PresentationNode", "Record", "Objective", "Lore", "InventoryItem", "PlugSet", "Collectible", "DamageType")

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.path)
        if request.url.path == "/Platform/Destiny2/Manifest/":
            paths = {f"Destiny{n}Definition": f"/common/{n}.json" for n in names}
            return httpx.Response(200, json={"Response": {"version": version, "jsonWorldComponentContentPaths": {"en": paths}}})
        rows = raw()[request.url.path.removeprefix("/common/").removesuffix(".json")]
        return httpx.Response(200, json={str(r["hash"]): r for r in [*rows, {"hash": 0, "redacted": True}]})

    return httpx.MockTransport(answer)


@pytest.mark.parametrize("name", ["triumphs", "arsenal", "lore"])
def test_tables_are_fetched_only_for_a_new_version(name: str, saved: dict[str, Any]) -> None:
    fetch = next(s for s in GAME.server.sources if s.name == name).fetch
    asked: list[str] = []
    with httpx.Client(transport=bungie(asked)) as client:
        first = fetch(client, None)
        assert {**first, "version": "1.0"} == saved[name] and len(asked) > 2
        asked.clear()
        assert fetch(client, first) is first and asked == ["/Platform/Destiny2/Manifest/"]
        assert fetch(client, {**first, "schema": 0}) is not first


@pytest.mark.parametrize("name", ["triumphs", "arsenal", "lore", "seasons"])
def test_too_little_is_not_published(name: str, saved: dict[str, Any]) -> None:
    with pytest.raises(SourceError):
        next(s for s in GAME.server.sources if s.name == name).validate(saved[name])


def test_a_table_in_a_new_form_is_an_error() -> None:
    with pytest.raises(SourceError, match="new form"):
        upstream.triumphs({upstream.TITLES: {"hash": 1}}, {}, {})


@pytest.mark.parametrize(("text", "said"), [("Unlock [Rosetta] Rosetta and", "Unlock Rosetta and"),
    ("[Reload] twice", "Reload twice"), ("a\r\n\n\n\nb", "a\n\nb")])
def test_pictures_in_a_text_become_words(text: str, said: str) -> None:
    assert upstream.plain(text) == said


# --- what the web half gets -------------------------------------------------


def test_titles(files: dict[str, Any]) -> None:
    seals = {s["name"]: s for s in files["titles"]["seals"]}
    assert {(s["title"], s["group"], s.get("during")) for s in seals.values()} == {
        ("Harbinger", "world", None), ("Ghost Writer", "event", "the Festival of the Lost"), ("Gumshoe", "world", None),
        ("Fatebreaker", "raid", None), ("Iconoclast", "raid", None)}
    assert [g["id"] for g in files["titles"]["groups"]] == ["world", "raid", "event"]
    assert any(t.get("gild") for t in seals["Ghost Writer"]["items"]) and not any(t.get("gild") for t in seals["Vault of Glass"]["items"])
    end = {t["name"]: t.get("req") for t in seals["Salvation's Edge"]["items"]}
    assert end["Scorched Grasp"] == "wq8" and end["Fragmented Truths"] is None
    ids = [t["id"] for s in seals.values() for t in s["items"]]
    assert len(ids) == len(set(ids))


def test_a_new_seal_has_a_place(saved: dict[str, Any]) -> None:
    more = copy.deepcopy(saved)
    more["triumphs"]["seals"].append({**more["triumphs"]["seals"][0], "id": "1"})
    assert GAME.server.build(more, load)["titles"]["seals"][-1]["group"] == "other"


def test_exotics(files: dict[str, Any]) -> None:
    items = {e["name"]: e for e in files["exotics"]["items"]}
    assert {n: items[n]["group"] for n in ("Ace of Spades", "Sunshot", "Gjallarhorn", "Synthoceps", "Orpheus Rig", "Geomag Stabilizers")} == {
        "Ace of Spades": "kinetic", "Sunshot": "energy", "Gjallarhorn": "power", "Synthoceps": "titan",
        "Orpheus Rig": "hunter", "Geomag Stabilizers": "warlock"}
    assert items["Sunshot"]["element"] == "Solar" and items["Synthoceps"]["element"] is None
    # The game has two of this one, and calls the other's catalyst by half its name.
    assert len(items["Outbreak Perfected"]["got"]) == 2 and items["Outbreak Perfected"]["catalyst"]["how"] and items["The Jade Rabbit"]["catalyst"]
    assert "catalyst" not in items["Synthoceps"] and all("gate" not in e and "lore" not in e for e in items.values())


def test_weapons(files: dict[str, Any]) -> None:
    items = {w["name"]: w for w in files["weapons"]["items"]}
    assert len(items) == len(files["weapons"]["items"]) and not any("(" in n for n in items)
    bringer = items["Fatebringer"]
    assert (bringer["frame"], bringer["kind"], bringer["element"], bringer["from"]) == ("Adaptive Frame", "Hand Cannon", "Kinetic", '"Vault of Glass" Raid')
    assert "Firefly" in bringer["perks"][1] and "Explosive Payload" in bringer["perks"][0]
    assert items["A Fine Memorial"]["from"] is None  # The game has a rule about rerolling there.
    assert {p for w in items.values() for c in w["perks"] for p in c} == set(files["weapons"]["perks"])
    assert all(len(c) == len(set(c)) for w in items.values() for c in w["perks"])


def test_pictures(saved: dict[str, Any], files: dict[str, Any]) -> None:
    pictures = GAME.server.assets(saved)
    assert pictures.pop("cover.jpg").startswith("https://shared.fastly.steamstatic.com/")
    assert all(re.fullmatch(r"[\w.-]+\.(png|jpg)", n) and u.startswith("https://www.bungie.net/common/destiny2_content/icons/") for n, u in pictures.items())
    shown = [i["icon"] for k in ("exotics", "weapons") for i in files[k]["items"]] + [s["icon"] for s in files["titles"]["seals"]]
    assert set(shown) <= set(pictures)


def test_lore(files: dict[str, Any], saved: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    listed, texts, problems = compile_lore(GAME.content / "lore", points, None, files["entries"])
    assert not problems
    entries = {e["title"]: e for e in listed["entries"]}
    assert len(entries) == 119 and {e["topic"] for e in listed["entries"]} == {s["id"] for s in listed["shelves"]}
    first = entries["Guardians and Ghosts"]
    assert "req" not in first and [b.get("req") for b in texts[first["id"]] if b["t"] == "gate"] == ["wq8"]
    assert entries["The Man They Call Cayde"]["req"] == FORSAKEN and entries["Chirality"]["req"] == "fs8"
    ace = entries["Ace of Spades"]
    assert ace["req"] == FORSAKEN and ace["refs"] == [f"exotic:{next(e['id'] for e in files['exotics']['items'] if e['name'] == 'Ace of Spades')}"]
    # One that can't be dated is left out.
    undated = GAME.server.build({**saved, "seasons": {"marks": {}, "items": {}}}, load)["entries"]
    assert not any(e["topic"] in {"arms", "armor"} for e in undated)


def test_every_book_is_placed_once() -> None:
    rules, gates = load("entries"), load("spoilers")["gates"]
    shelves = {s["id"] for s in yaml.safe_load((GAME.content / "lore/shelves.yaml").read_text("utf-8"))}
    ids = [b["id"] for books in rules.values() for b in books]
    assert len(ids) == len(set(ids)) == 108 and set(rules) <= shelves and {b["gate"] for books in rules.values() for b in books} <= set(gates)


def test_numbered_pages_are_put_in_order() -> None:
    pages = [["Entry 7: C", "", "c"], ["Entry 1: A", "", "a"], ["Entry 10: D", "", "d"]]
    assert [p[2] for p in lore.ordered(pages)] == ["a", "c", "d"]
    mixed = [["Entry 2: B", "", "b"], ["Prologue", "", "a"]]
    assert lore.ordered(mixed) == mixed and lore.ordered([]) == []


def test_what_is_ahead_is_a_known_point(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    rules = load("spoilers")
    assert {x for g in rules["gates"].values() if g for x in leaves(g)} <= points
    assert set(rules["seasons"].values()) | set(rules["terms"].values()) <= set(rules["gates"])
    assert set(files["proof"].values()) <= points


def test_the_story(files: dict[str, Any]) -> None:
    points = {p["id"]: p for p in files["progress"]["points"]}
    assert points["sk1"]["requires"] == [] and points["sk5"]["requires"] == ["sk4"] and points["wq1"]["requires"] == []
    assert all(points[p]["kind"] == "past" and points[p]["requires"] == [] for p in ("p1", "p2", "p3", "p4"))


def test_achievements(files: dict[str, Any]) -> None:
    listed = files["achievements"]
    assert sorted(i["id"] for i in listed["items"]) == sorted(f"ach_{n}" for n in range(1, 24))
    assert not achievements.problems(listed, {p["id"] for p in files["progress"]["points"]})


def test_updates(files: dict[str, Any]) -> None:
    new, monument = files["news"]
    assert new["title"] == NEWS["items"][0]["title"] and new["added"] == []
    assert monument["title"] == "Monument of Triumph" and monument["added"]


def test_only_what_changes_the_game_is_news() -> None:
    news = sys.modules[GAME.server.build.__module__.rsplit(".", 1)[0]].NEWS
    titles = {"Monument of Triumph is Live": True, "Destiny 2: Renegades": True,
              "This Week in Destiny - 11/20/2025": False, "Monument of Triumph Trailer": False,
              "Making of a Renegade ViDoc": False, "Destiny 2: Monument of Triumph Update": False, "Deadlands Cosmetics Bundle": False}
    assert {t: bool(re.search(news, t)) for t in titles} == titles


def test_without_any_data() -> None:
    files = GAME.server.build({}, load)
    assert files["titles"]["seals"] == files["exotics"]["items"] == files["weapons"]["items"] == files["entries"] == [] and files["week"]["raids"]


def test_the_saved_texts_are_made_up() -> None:
    data = raw()
    assert all("made-up" in t["displayProperties"]["description"].lower() for t in data["Lore"])
    assert all("Made-up" in i["displayProperties"]["description"] for i in data["InventoryItem"] if i["itemType"] == 19)


# --- Bungie's servers -------------------------------------------------------


def ask(handler: Callable[[httpx.Request], httpx.Response], who: str | None = "Made-up Guardian#0042") -> Any:
    async def run() -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await (account.lookup(client, who, key=KEY) if who else live.lookup(client, key=KEY))

    return asyncio.run(run())


def said(value: Any, code: int = 1, status: int = 200, **more: Any) -> httpx.Response:
    return httpx.Response(status, json={"Response": value, "ErrorCode": code, "ThrottleSeconds": 0, **more})


def test_a_player() -> None:
    asked: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request)
        if request.method == "POST":
            return said([{"membershipType": n, "membershipId": str(n * 11), "crossSaveOverride": 3} for n in (1, 3)])
        return said(player())

    found = ask(answer)
    assert json.loads(asked[0].content) == {"displayName": "Made-up Guardian", "displayNameCode": 42}
    assert "/Destiny2/3/Profile/33/" in str(asked[1].url) and all(r.headers["X-API-Key"] == KEY and r.url.host == "www.bungie.net" for r in asked)
    seal = [str(c["recordHash"]) for c in next(n for n in raw()["PresentationNode"] if n["hash"] == int(SHADOWKEEP))["children"]["records"]]
    records = found.data["records"]
    assert found.data["name"] == "Made-up Guardian" and records[WITCH_QUEEN] is True and all(records[r] is True for r in seal[:-2])
    # Half done on the account, and less on one character. What hasn't begun isn't there.
    assert records[seal[-2]] == 50 and seal[-1] not in records
    assert len(found.data["items"]) == 3 and "33" not in json.dumps(found.data["source"]) and found.ttl >= 60


@pytest.mark.parametrize(("code", "status", "error"), [
    (2101, 401, "bad_key"), (2102, 401, "bad_key"), (51, 200, "rate_limited"), (1672, 503, "rate_limited"), (217, 500, "not_found"), (1665, 500, "private"),
    (5, 503, "unavailable"), (9999, 500, "unavailable")])
def test_what_bungie_refuses(code: int, status: int, error: str) -> None:
    for who in ("Made-up#1", None):
        with pytest.raises(AccountError, match=error):
            ask(lambda _: said(None, code, status), who)


def test_bungie_says_how_long_to_wait() -> None:
    with pytest.raises(AccountError) as error:
        ask(lambda _: said(None, 36, ThrottleSeconds=700))
    assert error.value.retry_after == 700


@pytest.mark.parametrize(("text", "error"), [
    ("<html>", "unavailable"), ('{"ErrorCode": 1, "Response": []}', "not_found"), ('{"ErrorCode": 1, "Response": [{}]}', "changed")])
def test_answers_that_make_no_sense(text: str, error: str) -> None:
    with pytest.raises(AccountError, match=error):
        ask(lambda _: httpx.Response(200, text=text))


def test_a_player_who_shares_nothing() -> None:
    closed = {"profile": player()["profile"], "profileRecords": {"privacy": 2}, "profileCollectibles": {"privacy": 2}}
    with pytest.raises(AccountError, match="private"):
        account.shape(closed)
    with pytest.raises(AccountError, match="changed"):
        account.shape({"profile": {}})
    half = account.shape({**closed, "profileRecords": player()["profileRecords"]})
    assert half["records"] and half["items"] == []


@pytest.mark.parametrize(("name", "good"), [("Made-up Guardian#0042", True), ("ひ#7", True), ("Guardian", False),
    ("Guardian#12345", False), ("a/b#1234", False), ("#1234", False)])
def test_names(name: str, good: bool) -> None:
    assert bool(re.fullmatch(account.ID, name)) is good


def test_this_week() -> None:
    found = ask(lambda r: said(milestones() if "Milestones" in r.url.path else vendors()), None).data
    assert found["milestones"] == {"1888320892": "2026-12-29T17:00:00Z"} and len(found["xur"]) == 4 and all(isinstance(i, str) for i in found["xur"])
    assert ask(lambda r: said({} if "Milestones" in r.url.path else {"sales": {"data": {}}}), None).data == {"milestones": {}, "xur": None}
    with pytest.raises(AccountError, match="changed"):
        live.shape([], {})


def test_every_raid_has_its_number() -> None:
    week = load("week")
    numbers = [r["milestone"] for r in week["raids"]]
    assert len(numbers) == len(set(numbers)) == 10 and all(n.isdigit() for n in numbers)
    seals = {s for listed in load("titles")["seals"].values() for s in listed}
    assert {a["seal"] for k in ("raids", "dungeons") for a in week[k] if "seal" in a} <= seals
