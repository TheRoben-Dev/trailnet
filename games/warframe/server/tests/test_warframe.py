from __future__ import annotations

import asyncio
import copy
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

from warframe_saved import MADE_UP, inputs, part, profile, raw, world

from trailnet import achievements
from trailnet.games import AccountError, SourceError, load_game
from trailnet.lore import compile_lore, leaves

GAME = load_game(Path(__file__).parents[2])
upstream, dataset, lore, live, account = (part(GAME, n) for n in ("upstream", "dataset", "lore", "live", "account"))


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
    return {i["name"]: i for i in files["mastery"]["items"]}


def test_items(files: dict[str, Any]) -> None:
    items = by_name(files)
    assert {(items[n]["group"], items[n]["each"], items[n]["cap"]) for n in ("Ash", "Voidrig", "Odonata", "Chesa Kubrow", "Bad Baby")} == {
        ("frame", 200, 30), ("vehicle", 200, 40), ("vehicle", 200, 30), ("companion", 200, 30)}
    assert (items["Kuva Bramma"]["each"], items["Kuva Bramma"]["cap"]) == (100, 40) and items["Tombfinger"]["group"] == "secondary"
    assert items["Imperator"]["group"] == "vehicle" and items["Imperator"]["each"] == 100
    assert items["Lato Prime"]["gone"] and "gone" not in items["Braton Prime"]
    assert items["Mote Prism"]["group"] == "amp" and items["Venari"]["each"] == 200
    ids = [i["id"] for i in files["mastery"]["items"]]
    assert len(ids) == len(set(ids)) and all(re.fullmatch(r"[0-9a-f]{8}", i) for i in ids)
    # The game's internal names say what a thing is, so they stay on the server.
    assert "/Lotus/" not in json.dumps({k: v for k, v in files.items() if k != "entries"})


def test_parts_lead_to_the_drop_table(files: dict[str, Any]) -> None:
    items, table = by_name(files), files["drops"]["items"]
    rhino = {p["name"]: p.get("drop") for p in items["Rhino Prime"]["parts"]}
    assert rhino["Blueprint"] == "Rhino Prime Blueprint" and rhino["Chassis"] == "Rhino Prime Chassis Blueprint" and rhino["Orokin Cell"] is None
    assert all(p["drop"] in table for i in items.values() for p in i["parts"] if "drop" in p)
    akbronco = items["Akbronco Prime"]["parts"]
    assert next(p for p in akbronco if p["name"] == "Bronco Prime") == {"name": "Bronco Prime", "count": 2, "item": items["Bronco Prime"]["id"]}


def test_ways_to_get_a_thing(files: dict[str, Any]) -> None:
    ways = {n: [w["text"] for w in i["ways"]] for n, i in by_name(files).items()}
    assert "credits" in ways["Skana"][0] and "dojo" in ways["Ignis"][0] and "Kuva Lich" in ways["Kuva Bramma"][0] and "Baro" in ways["Prisma Skana"][0]
    assert by_name(files)["Coda Hema"]["ways"][0]["req"] == "q22"
    named = {n for line in load("mastery")["from"]["items"] for n in line["names"]}
    assert not re.search(r"platinum|buy", json.dumps(ways), re.IGNORECASE) and "Excalibur Umbra" in named


def test_the_drop_table(files: dict[str, Any]) -> None:
    drops = files["drops"]
    assert not any("<b>" in p or re.search(r"\((Exceptional|Flawless|Radiant)\)", p) for p in drops["places"])
    chances = {drops["places"][line[0]]: line[1] for line in drops["items"]["Rhino Prime Chassis Blueprint"]}
    assert chances and all(p.endswith(" Relic") and c in (25.33, 11, 2) for p, c in chances.items())
    number = str(next(n for n, p in enumerate(drops["places"]) if p.startswith("Höllvania/")))
    assert drops["ahead"]["places"][number] == "q22" and drops["ahead"]["items"]["Emerald Archon Shard"] == "q18"
    assert "Rhino Prime Chassis Blueprint" not in drops["ahead"]["items"]


def test_a_drop_without_a_chance_is_left_out() -> None:
    rows = [{"place": "Somebody", "item": f"Thing {n}", "chance": c} for n, c in enumerate((None, "NaN", 0, "2.5", 7))]
    assert upstream.drops(rows, {"hash": "1", "modified": 1})["items"] == {"Thing 3": [[0, 2.5]], "Thing 4": [[0, 7.0]]}


def test_a_changed_drop_table_is_refused() -> None:
    with pytest.raises(SourceError):
        upstream.drops([{"where": "Earth"}], {"hash": "1", "modified": 1})
    with pytest.raises(SourceError):
        upstream.validate_drops({"items": {}, "places": []})


def test_the_star_chart(files: dict[str, Any]) -> None:
    nodes = files["nodes"]["nodes"]
    assert nodes["SolNode27"] == {"name": "E Prime", "system": "Earth", "exp": 24}
    assert (nodes["CeresToJupiterJunction"]["system"], nodes["CeresToJupiterJunction"]["exp"]) == ("Ceres", 1000)
    assert nodes["SolNode300"]["req"] == "q09" and nodes["SolNode300"]["proves"] == "q09" and nodes["TauNode104"]["req"] == "q27"
    assert nodes["SolNode850"]["req"] == "q22" and "req" not in nodes["SolNode2"]


def test_every_requirement_is_a_quest(files: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    spoilers = load("spoilers")
    found = [r for k in ("systems", "places", "terms", "items", "groups") for r in spoilers[k].values()]
    found += [i["req"] for i in files["mastery"]["items"] if "req" in i] + [w["req"] for i in files["mastery"]["items"] for w in i["ways"] if "req" in w]
    found += [n["req"] for n in files["nodes"]["nodes"].values() if "req" in n] + [s["req"] for s in files["mastery"]["skills"] if "req" in s]
    found += [files["proof"]["operator"], *files["proof"]["steam"].values(), *load("quests")["keys"].values()]
    assert {leaf for r in found for leaf in leaves(r)} <= points
    done: set[str] = set()
    for p in files["progress"]["points"]:
        assert set(p["requires"]) <= done | points and p["id"] not in p["requires"]
        done.add(p["id"])
    assert achievements.problems(files["achievements"], points) == []
    assert set(files["proof"]["steam"]) <= {a["id"] for a in files["achievements"]["items"]} and len(files["achievements"]["items"]) == 193


def test_lore(files: dict[str, Any], saved: dict[str, Any]) -> None:
    points = {p["id"] for p in files["progress"]["points"]}
    shelves, texts, problems = compile_lore(GAME.content / "lore", points, None, files["entries"])
    assert problems == [] and len(shelves["entries"]) == 23 + 2 and {e["topic"] for e in shelves["entries"]} == {s["id"] for s in shelves["shelves"]}
    entry = next(e for e in shelves["entries"] if e["title"] == "What Ordis forgot")
    said = json.dumps(texts[entry["id"]], ensure_ascii=False)
    # The 43 parts are in the order of their own numbers, which aren't shown.
    assert entry["req"] == "q09" and said.count("Made-up secret") == 43 and "[" + "1]" not in said and "^" not in said
    keys = {f["key"] for f in saved["codex"]["lore"]}
    exact = {p for rule in load("entries")["fragments"] for p in rule["parts"] if "*" not in p}
    assert exact <= keys


def test_it_builds_without_any_data() -> None:
    files = GAME.server.build({}, load)
    assert files["mastery"]["items"] == [] and files["drops"]["places"] == [] and files["entries"] == []


def test_pictures(saved: dict[str, Any], files: dict[str, Any]) -> None:
    wanted = GAME.server.assets(saved)
    assert wanted.pop("cover.jpg").startswith("https://shared.fastly.steamstatic.com/")
    assert {i["image"] for i in files["mastery"]["items"] if i["image"]} == set(wanted)
    assert all(re.fullmatch(r"[0-9a-f]{8}\.png", n) and u.startswith(upstream.PICTURES) and " " not in u for n, u in wanted.items())
    assert set(GAME.server.assets({})) == {"cover.jpg"}


def packed(files: dict[str, Any]) -> bytes:
    out = io.BytesIO()
    with tarfile.open(fileobj=out, mode="w:gz") as tar:
        for name, value in files.items():
            info = tarfile.TarInfo(f"package/{name}")
            info.size = len(body := json.dumps(value).encode())
            tar.addfile(info, io.BytesIO(body))
    return out.getvalue()


def test_a_package_is_only_downloaded_when_it_is_new_and_whole() -> None:
    import base64
    import hashlib

    archive = packed({"data/json/A.json": [1], "data/json/B.json": [2]})
    dist = {"tarball": f"{upstream.NPM}/x/-/x.tgz", "integrity": "sha512-" + base64.b64encode(hashlib.sha512(archive).digest()).decode()}
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url.path)
        return httpx.Response(200, content=archive) if request.url.path.endswith(".tgz") else httpx.Response(200, json={"version": "2", "dist": dist})

    client = httpx.Client(transport=httpx.MockTransport(answer))
    assert upstream.package(client, "x", {"data/json/A.json"}, None) == ("2", {"A": [1]}) and len(asked) == 2
    assert upstream.package(client, "x", {"data/json/A.json"}, {"version": "2", "schema": upstream.SCHEMA}) == ("2", None) and len(asked) == 3
    with pytest.raises(SourceError, match="1 of 2"):
        upstream.package(client, "x", {"data/json/A.json", "gone.json"}, None)
    dist["integrity"] = "sha512-AAAA"
    with pytest.raises(SourceError, match="damaged"):
        upstream.package(client, "x", {"data/json/A.json"}, None)


def test_live_data() -> None:
    now = 1_800_000_000
    state = live.shape(world(now))
    assert [f["tier"] for f in state["fissures"]] == sorted(f["tier"] for f in state["fissures"]) and len(state["fissures"]) == 10
    storm = next(f for f in state["fissures"] if f["storm"])
    assert storm["node"] == "CrewBattleNode512" and storm["until"] == (now + 70 * 60) * 1000 and storm["mission"] is None
    assert sum(f["hard"] for f in state["fissures"]) == 1 and len(state["sortie"]["missions"]) == 3 and state["archon"]["missions"][0]["modifier"] is None
    skana = next(i["id"] for i in inputs(GAME)["items"]["items"] if i["name"] == "Prisma Skana")
    assert state["trader"]["stock"][0] == [skana, 510, 175000]


@pytest.mark.parametrize("change", [{"ActiveMissions": None}, {"ActiveMissions": [{}]}, {"Sorties": [{"Boss": 1}]}])
def test_live_data_in_a_new_form_is_an_error(change: dict[str, Any]) -> None:
    with pytest.raises(AccountError, match="changed"):
        live.shape({**world(), **change})


def test_live_data_without_the_extras_still_works() -> None:
    state = live.shape({"ActiveMissions": []})
    assert state == {"fissures": [], "sortie": None, "archon": None, "trader": None}


def test_a_profile() -> None:
    player = account.shape(profile())
    assert (player["name"], player["rank"], player["operator"]) == ("MadeUp", 4, False)
    assert player["nodes"] == {"SolNode27": 3, "SolNode2": 1, "EarthToMarsJunction": 1, "SolNode450": 1}
    assert player["skills"] == {"LPS_PILOTING": 3, "LPS_GUNNERY": 2}
    volt = next(i["id"] for i in inputs(GAME)["items"]["items"] if i["name"] == "Volt")
    assert player["xp"][volt] == 400000 and MADE_UP not in json.dumps(player)


def test_a_profile_in_a_new_form_is_an_error() -> None:
    broken = copy.deepcopy(profile())
    del broken["Results"][0]["LoadOutInventory"]
    with pytest.raises(AccountError, match="changed"):
        account.shape(broken)
    with pytest.raises(AccountError, match="not_found"):
        account.shape({"Results": []})


@pytest.mark.parametrize(("module", "status", "code"), [
    ("account", 200, None), ("account", 403, "rate_limited"), ("account", 409, "rate_limited"), ("account", 400, "not_found"), ("account", 500, "unavailable"),
    ("live", 200, None), ("live", 403, "rate_limited"), ("live", 503, "unavailable")])
def test_the_games_servers(module: str, status: int, code: str | None) -> None:
    asked: list[httpx.URL] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(request.url)
        return httpx.Response(status, text=json.dumps(world() if module == "live" else profile()), headers={"content-type": "text/html"})

    async def run() -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(answer)) as client:
            return await (live.lookup(client) if module == "live" else account.lookup(client, f"ps4~{MADE_UP}"))

    if code:
        with pytest.raises(AccountError, match=code):
            asyncio.run(run())
    else:
        assert asyncio.run(run()).ttl >= 60
    assert asked[0].host == ("api.warframe.com" if module == "live" else "api-ps4.warframe.com")


def test_an_unknown_account_comes_as_409() -> None:
    async def run() -> None:
        answer = httpx.MockTransport(lambda _: httpx.Response(409, text="Could not find requested account"))
        async with httpx.AsyncClient(transport=answer) as client:
            await account.lookup(client, f"pc~{MADE_UP}")

    with pytest.raises(AccountError, match="not_found"):
        asyncio.run(run())


@pytest.mark.parametrize(("text", "good"), [(f"pc~{MADE_UP}", True), (f"xbox~{MADE_UP}", False), ("pc~MadeUp", False), (f"pc~{MADE_UP}&x=1", False)])
def test_ids(text: str, good: bool) -> None:
    assert bool(re.fullmatch(account.ID, text)) is good


def test_the_saved_texts_are_made_up() -> None:
    words = raw()["codex"]["dict.en"]
    assert all("ade-up" in v or v == "" for k, v in words.items() if k.startswith(("/x/", "/y/", "/z/")))
    assert max(len(v) for k, v in words.items() if not k.startswith(("/x/", "/y/", "/z/"))) < 80


def test_updates(files: dict[str, Any]) -> None:
    """Kinds of things are open, and a name without a rule waits for the newest quest. Sales are left out."""
    place, tau = files["news"]
    last = [p["id"] for p in files["progress"]["points"] if p["kind"] == "main"][-1]
    assert place["req"] and "req" not in tau and "headings" not in tau
    assert {a["text"]: a.get("req") for a in tau["added"]} == {
        "67th Warframe: Madeupname": last, "New Warframe: Volt": None, "New Faction: The Haulers": last, "New Game Modes": None}
