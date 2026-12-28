from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from saved import inputs, part, read

from trailnet.games import AccountError, SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
resources, builds, quests, account, activities, lore, news, upgrades, warps = (
    part(GAME, n) for n in ("resources", "builds", "quests", "account", "activities", "lore", "news", "upgrades", "warps"))


@pytest.fixture(scope="module")
def saved() -> dict[str, Any]:
    return inputs(GAME)


def test_resources(saved: dict[str, Any]) -> None:
    data = saved["resources"]
    acheron = data["characters"]["1308"]
    assert (acheron["name"], acheron["path"], acheron["element"], acheron["rarity"]) == ("Acheron", "Nihility", "Lightning", 5)
    # In-game base ATK of a level 80 Acheron is 698. Six ascensions, then 79 levels.
    base, step = acheron["base"][6]["atk"]
    assert int(base + step * 79) == 698
    assert sum(v for p, v in acheron["traces"].values() if p == "AttackAddedRatio") == pytest.approx(0.28)
    assert data["characters"]["8006"]["twin"] == "8005"
    assert data["characters"]["1224"]["name"] == "March 7th • The Hunt"
    assert data["sets"]["117"]["places"] == ["Cavern of Corrosion: The Reverie (Dreamscape)"]
    assert data["lightCones"]["23024"]["stats"][0] == {"CriticalDamageBase": 0.36}


def test_resources_reject_a_changed_schema() -> None:
    raw = read("starrailres")
    del raw["files"]["relics"]["61171"]["set_id"]
    with pytest.raises(SourceError):
        resources.normalize(raw["files"], raw["info"])


def test_builds() -> None:
    data = builds.normalize({k: v.encode() for k, v in read("optimizer").items()})
    builds.validate(data)
    assert len(data["characters"]) == 109 and data["problems"] == {}
    acheron = data["characters"]["1308"]
    assert acheron["mains"]["rope"] == ["AttackAddedRatio"] and acheron["cone"] == "23024"
    assert acheron["variants"][0]["sets"][0]["names"] == ["Pioneer Diver of Dead Waters"]
    speeds = {cid: c["variants"][0]["speed"] for cid, c in data["characters"].items() if c["variants"] and c["variants"][0]["speed"]}
    assert speeds["1409"] == 200 and acheron["variants"][0]["speed"] is None and all(100 <= s <= 200 for s in speeds.values())
    # Announced but unreleased characters are in the source. They must not get through.
    assert "1514" not in data["released"] and "1514" not in json.dumps(data["characters"])


def test_an_unreadable_speed_target_only_loses_the_target() -> None:
    files = read("optimizer")
    path = next(p for p, s in files.items() if "threshold: 200" in s)
    files[path] = files[path].replace("threshold: 200", "threshold: fastest(200)")
    data = builds.normalize({k: v.encode() for k, v in files.items()})
    assert data["problems"] == {} and data["characters"]["1409"]["variants"][0]["speed"] is None


def test_one_unreadable_character_does_not_lose_the_rest() -> None:
    files = read("optimizer")
    path = next(p for p, s in files.items() if "'1308'" in s and "conditionals/character" in p)
    files[path] = files[path].replace("Stats.CD", "Stats.NewThing")
    data = builds.normalize({k: v.encode() for k, v in files.items()})
    assert "1308" in data["problems"] and "1308" not in data["characters"] and len(data["characters"]) > 100


def test_builds_fetch_only_what_changed(monkeypatch: pytest.MonkeyPatch) -> None:
    files, seen = read("optimizer"), []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        if request.url.path.endswith("/git/trees/main"):
            return httpx.Response(200, json={"truncated": False, "tree": [{"path": p, "type": "blob", "sha": str(len(s))} for p, s in files.items()]})
        if request.url.path.endswith("/commits/main"):
            return httpx.Response(200, text="c0ffee")
        return httpx.Response(200, text=files[request.url.path.split("/c0ffee/")[1]])

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        first = builds.fetch(client, None)
        assert first["commit"] == "c0ffee" and len(seen) == len(files) + 2
        seen.clear()
        assert builds.fetch(client, first) is first and len(seen) == 2


def test_quests() -> None:
    raw = read("missions")
    data = quests.normalize(raw["missions"], raw["chapters"], raw["version"], raw["text"])
    points = {p["id"]: p for p in data["points"]}
    main = [p for p in data["points"] if p["kind"] == "main"]
    assert main[0]["title"] == "Chaos In the Deep" and main[0]["requires"] == []
    assert all(set(p["requires"]) <= set(points) for p in points.values())
    assert all(points[r]["order"] < p["order"] for p in points.values() for r in p["requires"])
    luofu = points["m1021501"]
    assert luofu["title"] == "A Dragon Gallant, Its Ocean Distant"
    with pytest.raises(SourceError):
        quests.normalize([{"nope": 1}], raw["chapters"], raw["version"], raw["text"])


def test_dataset(saved: dict[str, Any]) -> None:
    import yaml

    def load(name: str) -> Any:
        return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))

    files = GAME.server.build(saved, load)
    roster = files["roster"]
    assert roster["characters"]["1308"]["req"] == "m1030701"
    assert roster["characters"]["1001"]["req"] is None
    assert roster["sets"]["117"]["req"] == "m1030701"
    # A character nobody tagged stays hidden instead of showing up.
    saved = {**saved, "resources": {**saved["resources"], "characters": {**saved["resources"]["characters"], "1999": saved["resources"]["characters"]["1308"]}}}
    assert GAME.server.build(saved, load)["roster"]["characters"]["1999"]["req"] == "!untagged"
    # Without any synced data, the calculator and progress still work.
    bare = GAME.server.build({}, load)
    assert bare["rates"]["types"] and bare["progress"]["points"] and bare["roster"]["characters"] == {}


def test_every_released_character_has_a_tag_and_every_place_is_known(saved: dict[str, Any]) -> None:
    import yaml

    spoilers = yaml.safe_load((GAME.content / "spoilers.yaml").read_text("utf-8"))
    ids = spoilers["characters"]["ids"]
    released = builds.normalize({k: v.encode() for k, v in read("optimizer").items()})["released"]
    assert [i for i in released if not i.endswith("b1") and i not in ids and i[:2] not in spoilers["characters"]["prefixes"]] == []
    assert [s for s, v in saved["resources"]["sets"].items() if v["kind"] == "planar" and s not in spoilers["sets"]] == []


def lookup(*replies: Any) -> Any:
    answers = list(replies)

    def handler(_: httpx.Request) -> httpx.Response:
        value = answers.pop(0)
        if isinstance(value, Exception):
            raise value
        return value if isinstance(value, httpx.Response) else httpx.Response(200, json=value)

    async def run() -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            return await account.lookup(client, "700000001")

    return asyncio.run(run()), len(answers)


def test_showcase_is_normalized() -> None:
    result, _ = lookup(read("showcase-made-up"))
    assert result.ttl == 60 and result.data["level"] == 66
    people = {c["id"]: c for c in result.data["characters"]}
    assert len(people) == 5  # Assist and showcase list the same people twice.
    assert people["1005"]["enhanced"] is True and people["1005"]["eidolon"] == 1 and people["1308"]["eidolon"] == 0
    assert people["1308"]["relics"][0]["subs"][0] == {"id": "8", "count": 3, "step": 3}
    assert people["1001"]["cone"] is None and people["1001"]["relics"] == []


def test_a_real_showcase_is_read_completely() -> None:
    result, _ = lookup(read("showcase-real"))
    people = {c["id"]: c for c in result.data["characters"]}
    assert {i: (c["level"], c["eidolon"], len(c["relics"])) for i, c in people.items()} == {
        "1308": (80, 1, 6), "1309": (80, 1, 6), "1407": (80, 0, 6), "1303": (80, 0, 6),
    }  # Eidolon 0 isn't in the answer at all.
    assert people["1308"]["cone"] == {"id": "21044", "level": 80, "ascension": 6, "rank": 5}
    assert people["1308"]["relics"][3]["subs"][0] == {"id": "2", "count": 2, "step": 3}


@pytest.mark.parametrize(("status", "code"), [(400, "invalid_id"), (404, "not_found"), (424, "maintenance"), (429, "rate_limited")])
def test_clear_answers_are_final(status: int, code: str) -> None:
    with pytest.raises(AccountError) as error:
        lookup(httpx.Response(status, headers={"retry-after": "30"}))  # A second request would find no answer and fail differently.
    assert error.value.code == code
    if status == 429:
        assert error.value.retry_after == 30


def test_the_second_source_is_only_for_outages() -> None:
    result, left = lookup(httpx.Response(503), read("showcase-made-up"))
    assert result.data["source"]["label"] == "Mihomo" and left == 0
    with pytest.raises(AccountError) as error:
        lookup(httpx.ConnectError("down"), httpx.Response(500))
    assert error.value.code == "unavailable"
    with pytest.raises(AccountError) as error:
        lookup({"detailInfo": {"avatarDetailList": [{"avatarId": 1}]}}, {"surprise": 1})
    assert error.value.code == "changed"


def test_empty_showcase_is_not_an_error() -> None:
    result, _ = lookup({"detailInfo": {"uid": 700000002, "level": 30}, "ttl": 60})
    assert result.data["characters"] == [] and result.data["level"] == 30


def board() -> tuple[dict[str, Any], dict[str, Any]]:
    raw = read("notices")
    return raw["list"], raw["content"]


def feed(saved: dict[str, Any]) -> dict[str, Any]:
    result: dict[str, Any] = GAME.server.build(saved, content)["news"]
    return result


def content(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


def test_news_dates(saved: dict[str, Any]) -> None:
    data = feed(saved)
    calendar = {e["name"]["text"]: e for e in data["calendar"]}
    # The warp ends at 11:59 server time and the season at 03:59 UTC+8. banners.yaml has the same moments from another source.
    assert calendar["Version 4.8 Event Warp: Phase I"]["to"] == "2027-01-13T10:59:00Z"
    roll = calendar["Containment Starts With a Roll"]
    assert (roll["from"], roll["to"], roll["level"]) == ("2027-01-13T11:00:00Z", "2027-01-31T19:59:00Z", 21)
    # "After the Version 4.8 update" is the start of the maintenance plus the time it takes.
    assert calendar["Gift of Odyssey"]["from"] == calendar["Version 4.8 Event Warp: Phase I"]["from"] == "2026-12-23T03:00:00Z"
    assert calendar["Intersecting Melodies"]["to"] is None and calendar["Intersecting Melodies"]["until"] == "Before the end of Version 5.0"
    assert calendar["Pure Fiction: Painted Mortal Realm"]["from"] == "2027-01-11T03:00:00Z"
    assert data["version"] == "4.8" and len(calendar) == len(data["calendar"]) == 10


def test_news_hides_what_it_does_not_know(saved: dict[str, Any]) -> None:
    items = {i["id"]: i for i in feed(saved)["items"]}
    mission = items["1495"]
    assert mission["title"]["req"] == {"all": ["m1054804", {"all": ["m1054705"]}]} and "Film Reel" not in mission["safeTitle"]
    free = [news.plain(line) for b in mission["blocks"] if not b.get("req") for line in news.lines(b)]
    assert "Trailblaze Level ≥ 21" in free and not any("Finality" in t or "Planarcadia" in t for t in free)
    robin = next(b for b in items["1433"]["blocks"] if "will return" in str(b))
    assert robin["refs"] == ["char:1512", "cone:23063"]
    # Without any names to compare with, every notice is treated as story.
    bare = feed({"news": saved["news"]})
    assert all(i["title"].get("req") for i in bare["items"] if "Phase I" in i["title"]["text"]) and all(e["name"].get("req") for e in bare["calendar"])


def test_news_says_what_a_version_added(saved: dict[str, Any]) -> None:
    added = {a["section"]: a["names"] for a in next(i for i in feed(saved)["items"] if i["kind"] == "Version")["added"]}
    assert {"Story", "Characters", "Light Cones", "Area", "Events"} <= set(added)
    # A name comes without its rarity and Path, and waits for the character's own rule. Whoever isn't in our data waits for the story.
    assert all("Star" not in n["text"] and n["text"][-1] != ")" and (n.get("refs") or n.get("req")) for n in added["Characters"] + added["Light Cones"])
    assert all(n.get("req") for section in ("Story", "Area") for n in added[section])
    assert "Gift of Odyssey" in [n["text"] for n in added["Events"] if not n.get("req")]


def test_news_never_sells(saved: dict[str, Any]) -> None:
    data = feed(saved)
    assert "1437" in {i["id"] for i in saved["news"]["items"]} and "1437" not in {i["id"] for i in data["items"]}
    text = json.dumps(data, ensure_ascii=False)
    assert not [w for w in ("Oneiric Shard", "Nameless Glory", "Nameless Medal", "Giftbox", "javascript:", "authkey") if w in text]


def test_news_without_a_sync() -> None:
    assert GAME.server.build({}, content)["news"] is None


def test_news_rejects_a_changed_schema() -> None:
    listing, bodies = board()
    del listing["data"]["list"][0]["list"][0]["end_time"]
    with pytest.raises(SourceError):
        news.normalize(listing, bodies)
    listing, bodies = board()
    with pytest.raises(SourceError):
        news.normalize({**listing, "retcode": -1}, bodies)
    for part_ in ("list", "pic_list"):
        listing["data"][part_] = []
    with pytest.raises(SourceError):
        news.validate(news.normalize(listing, bodies))


def test_banners_come_from_the_notices(saved: dict[str, Any]) -> None:
    banners = GAME.server.build(saved, content)["banners"]
    assert len({b["id"] for b in banners}) == len(banners)
    by_id = {b["id"]: b for b in banners}
    robin = by_id["b480-robin"]  # The hand-written id, with what the notice says.
    assert (robin["characters"], robin["from"], robin["to"], robin["news"]) == (["1512"], "2026-12-23T03:00:00Z", "2027-01-13T10:59:00Z", "1433")
    # The notice says that these collaboration characters share the normal counter. Fate's have their own.
    assert by_id["b480-ellen"]["type"] == "character"
    cone = next(b for b in banners if b.get("cones") == ["23063"])
    assert cone["type"] == "cone" and cone["to"] == robin["to"]
    fate = [b for b in banners if b.get("news") == "1480"]
    assert {b["type"] for b in fate} == {"collabCharacter", "collabCone"} and all(b["to"] is None for b in fate)
    # What our data doesn't know waits for the newest story, as in the news. A banner no notice has yet stays as it was entered.
    assert all(b["req"] == "m1054804" for b in banners if "name" in b)
    assert by_id["b480-aventurine"]["checked"] and "news" not in by_id["b480-aventurine"]
    assert not {"Natasha", "Pela", "Hanya"} & {b.get("name") for b in banners}


def test_a_local_banner_wins_over_the_notice(saved: dict[str, Any]) -> None:
    mine = {"id": "mine", "type": "character", "characters": ["1512"], "from": "2026-12-23T03:00:00Z", "to": "2027-01-10T00:00:00Z", "local": True}
    built = GAME.server.build(saved, lambda name: [mine] if name == "banners" else content(name))["banners"]
    assert [b["id"] for b in built if b.get("characters") == ["1512"]] == ["mine"]


def test_banners_outlast_their_notice_and_keep_their_id(saved: dict[str, Any]) -> None:
    first = warps.read(saved["news"])
    ellen, robin, fate = (next(w for w in first if w["name"].startswith(n)) for n in ("Ellen", "Robin", "Saber"))
    before, later = {"warps": first}, warps.moment("2027-01-20T00:00:00Z")
    # Phase one's notice is gone, but its longer banners still run. One without an end can't be kept safely.
    assert {w["name"] for w in warps.remember([], before, set(), later)} >= {"Ellen", "Astra Yao"}
    assert not {robin["id"], fate["id"]} & {w["id"] for w in warps.remember([], before, set(), later)}
    # If the notice is still there without the banner, it was withdrawn.
    assert warps.remember([], before, {"1433"}, later) == []
    moved = {**ellen, "id": "w-new", "to": "2027-02-03T19:59:00Z"}
    assert [(w["id"], w["to"]) for w in warps.remember([moved], before, {"1433", "1480"}, later)] == [(ellen["id"], moved["to"])]
    rerun = {**ellen, "id": "w-new", "from": "2027-08-01T03:00:00Z", "to": "2027-08-21T03:00:00Z"}
    assert "w-new" in {w["id"] for w in warps.remember([rerun], before, set(), later)}


def test_news_sends_no_account() -> None:
    listing, bodies = board()
    seen = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=listing if request.url.path.endswith("getAnnList") else bodies)

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        fresh = warps.fetch(client, None)
        news.validate(fresh)
        assert warps.fetch(client, fresh)["warps"] == fresh["warps"] != []
    assert len(seen) == 4 and all(r.url.params["uid"] == "1" and "cookie" not in r.headers for r in seen)


def test_activities(saved: dict[str, Any]) -> None:
    data = saved["activities"]
    activities.validate(data)
    assert set(data["cycles"]) == {"moc", "pf", "as"} and all(len(c["stages"]) >= 4 for v in data["cycles"].values() for c in v)
    farmed = {f["id"]: f for f in data["farmed"]}
    assert farmed["1303"]["weak"] == ["Lightning", "Wind", "Imaginary"] and farmed["1303"]["listed"]  # The game calls Lightning "Thunder".
    # The game lists nothing for the newest cavern. All 7 enemies are weak to Wind and Quantum, and 1 to Fire.
    assert farmed["1217"]["weak"] == ["Wind", "Quantum"] and not farmed["1217"]["listed"]
    raw = read("activities")
    del raw["ChallengeMazeConfig"][0]["DamageType1"]
    with pytest.raises(SourceError):
        activities.normalize(raw)


def test_only_a_cycle_that_has_started_is_published(saved: dict[str, Any]) -> None:
    import yaml

    def load(name: str) -> Any:
        return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))

    cycle = saved["activities"]["cycles"]["moc"][-1]
    later = {**cycle, "id": "9999", "from": "2999-01-01T04:00:00+00:00", "to": "2999-02-01T04:00:00+00:00"}
    data = {**saved["activities"], "cycles": {**saved["activities"]["cycles"], "moc": [cycle, later]}}
    built = GAME.server.build({**saved, "activities": data}, load)["activities"]
    assert next(a for a in built if a["id"] == "moc")["to"] == cycle["to"]
    # Every place has a spoiler tag, and one nobody tagged stays hidden.
    assert len(built) == 30 and all(a["req"] != "!untagged" for a in built)
    echoes = {**saved["resources"]["echoes"], "110501": "Echo of War: Somewhere New"}
    built = GAME.server.build({**saved, "resources": {**saved["resources"], "echoes": echoes}}, load)["activities"]
    assert next(a for a in built if a["id"] == "1301")["req"] == "!untagged"
    assert GAME.server.build({k: v for k, v in saved.items() if k != "activities"}, load)["activities"] == []


def test_activities_are_only_fetched_after_a_change(monkeypatch: pytest.MonkeyPatch) -> None:
    raw, seen = read("activities"), []
    monkeypatch.setattr(activities, "PAUSE", 0)

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        if request.url.path.endswith("/commits"):
            return httpx.Response(200, json=[{"id": "c0ffee"}])
        return httpx.Response(200, json=raw[request.url.path.split("/")[-1].removesuffix(".json")])

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        first = activities.fetch(client, None)
        assert len(seen) == len(activities.TABLES) + 1
        assert activities.fetch(client, first) is first and len(seen) == len(activities.TABLES) + 2


def test_upgrade_costs(saved: dict[str, Any]) -> None:
    levels = saved["upgrades"]
    upgrades.validate(levels)
    assert sum(levels["exp"]) == 5_797_920 and levels["books"]["213"] == 20_000
    assert levels["power"] == {"calyx": 10, "shadow": 30, "echo": 30} and levels["echoWeekly"] == 3
    assert levels["compose"]["110223"] == ["110222", 3]
    nodes = saved["resources"]["characters"]["1308"]["costs"]["nodes"]
    assert len(nodes) == 17 and nodes["002"]["name"] == "Skill" and len(nodes["002"]["steps"]) == 10
    assert nodes["101"]["kind"] == "ability" and nodes["201"]["kind"] == "stat"
    # An enhanced kit repeats the tree. It must not be paid for twice.
    assert len(saved["resources"]["characters"]["1310"]["costs"]["nodes"]) == 17


def test_upgrade_places_are_read_in_every_spelling() -> None:
    assert upgrades.place("Calyx (Storage Zone)") == "Calyx: Storage Zone"
    assert upgrades.place("Calyx: The Reverie (Dreamscape)") == "Calyx: The Reverie (Dreamscape)"
    assert upgrades.place('Calyx ""Radiant Scarwood" Grove of Epiphany"') == "Calyx: Radiant Scarwood Grove of Epiphany"
    assert upgrades.place("Calyx (Golden)") is None and upgrades.place("Embers Exchange") is None


def test_upgrades_hide_what_they_do_not_know(saved: dict[str, Any]) -> None:
    def load(name: str) -> Any:
        return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))

    items = {**saved["resources"]["items"], "119001": {"name": "X", "rarity": 2, "kind": "enemy", "places": []},
             "110999": {"name": "Y", "rarity": 4, "kind": "shadow", "places": ["Stagnant Shadow: Nowhere Yet"]}}
    files = GAME.server.build({**saved, "resources": {**saved["resources"], "items": items}}, load)
    assert files["upgrades"]["items"]["119001"]["req"] == "!untagged"
    assert files["upgrades"]["items"]["110999"]["req"] == {"any": ["!untagged"]}
    assert "costs" not in files["roster"]["characters"]["1308"]
    # Data saved by an older version has no costs, and the numbers may not have been synced yet.
    assert GAME.server.build({k: v for k, v in saved.items() if k != "upgrades"}, load)["upgrades"] is None


def test_upgrades_reject_a_changed_schema() -> None:
    for table, change in (("ExpType", []), ("ConstValueCommon", []), ("FarmElementConfig", [{"StaminaCost": 30}, {"StaminaCost": 40}])):
        with pytest.raises(SourceError):
            upgrades.normalize({**read("upgrades"), table: change})


def test_upgrades_are_only_fetched_after_a_change(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(upgrades, "PAUSE", 0)
    tables, seen = read("upgrades"), []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        if request.url.path.endswith("/commits"):
            return httpx.Response(200, json=[{"id": "c0ffee"}])
        return httpx.Response(200, json=tables[request.url.path.rsplit("/", 1)[1].removesuffix(".json")])

    with httpx.Client(transport=httpx.MockTransport(handler)) as client:
        first = upgrades.fetch(client, None)
        assert len(seen) == len(upgrades.TABLES) + 1
        assert upgrades.fetch(client, first) is first and len(seen) == len(upgrades.TABLES) + 2


def test_cycles_listed_ahead_do_not_push_out_the_current_one() -> None:
    raw = read("activities")
    group = raw["ChallengeBossGroupConfig"][-1]
    stage = next(s for s in raw["ChallengeBossMazeConfig"] if s["GroupID"] == group["GroupID"])
    for i in range(1, 5):
        raw["ChallengeBossGroupConfig"].append({"GroupID": 9000 + i, "ScheduleDataID": 9000 + i})
        raw["ScheduleDataChallengeBoss"].append({"ID": 9000 + i, "BeginTime": f"209{i}-01-01 04:00:00", "EndTime": f"209{i}-02-01 04:00:00"})
        raw["ChallengeBossMazeConfig"].append({**stage, "GroupID": 9000 + i})
    assert "3022" in [c["id"] for c in activities.normalize(raw)["cycles"]["as"]]


def test_the_games_own_texts(saved: dict[str, Any]) -> None:
    def load(name: str) -> Any:
        return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))

    entries = GAME.server.build(saved, load)["entries"]
    found = {(e["topic"], e["title"], str(e.get("req"))): e for e in entries}
    said = str(entries)
    # What nobody placed, what the bookshelf doesn't show and what isn't out yet are left out, not even listed as hidden.
    assert not [w for w in ("ZQUNPLACED", "ZQUNSHELVED", "ZQUNRELEASED", "ZQNOBODY") if w in said]
    # Volumes that came out later wait for their own part of the story.
    report = found["station", "Lost umbrella report", "m1000402"]
    assert "Part 3" not in str(report) and ("station", "Lost umbrella report (continued)", "m1011503") in found
    assert "Trailblazer" in str(report) and "them" in str(report) and "<" not in str(report)
    # The archive entry is open, and its later version waits for the mission the game itself names.
    akivili = found["aeons", "Akivili the Trailblaze", "None"]
    assert "...A train?" in str(akivili) and [b["req"] for b in akivili["blocks"] if b["t"] == "gate"] == ["m1033101"]
    assert ("archive", "Penacony (Location)", "m1030701") in found
    # Every part of the log waits for its own mission.
    log = next(e for e in entries if e["topic"] == "chronicle")
    assert log["req"] == "m1000101" and [b["req"] for b in log["blocks"]][:2] == ["m1000101", "m1000201"]
    acheron = next(e for e in entries if e["refs"] == ["char:1308"])
    assert "m1034109" in str(acheron["req"]) and acheron["blocks"][-1]["req"] == "m1033101"
    assert [e["title"] for e in entries if e["topic"] == "relics"] == ["Passerby of Wandering Cloud", "Space Sealing Station"]
    with pytest.raises(SourceError):
        lore.validate(saved["lore"])


def test_texts_reject_a_changed_schema() -> None:
    raw = read("lore")
    del raw["tables"]["LocalbookConfig"][0]["BookSeriesID"]
    with pytest.raises(SourceError):
        lore.normalize(raw["tables"], raw["texts"])


def test_text_keys() -> None:
    assert lore.xxh64(b"") == 0xEF46DB3751D8E999 and lore.xxh64(b"RelicStoryContent_31011") == 7037785275127053561
