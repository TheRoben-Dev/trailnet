from __future__ import annotations

import asyncio
import copy
import json
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
import yaml

sys.path.insert(0, str(Path(__file__).parent))

from zzz_saved import inputs, part, read

from trailnet.games import AccountError, SourceError, load_game

GAME = load_game(Path(__file__).parents[2])
account, builds, dataset, lore, news, resources, tables, upgrades, warps = (
    part(GAME, n) for n in ("account", "builds", "dataset", "lore", "news", "resources", "tables", "upgrades", "warps"))


def load(name: str) -> Any:
    return yaml.safe_load((GAME.content / f"{name}.yaml").read_text("utf-8"))


@pytest.fixture(scope="module")
def saved() -> dict[str, Any]:
    return inputs(GAME)


@pytest.fixture(scope="module")
def files(saved: dict[str, Any]) -> dict[str, Any]:
    return GAME.server.build(saved, load)


def test_resources(saved: dict[str, Any]) -> None:
    data = saved["resources"]
    resources.validate(data)
    ellen = data["agents"]["1191"]
    assert (ellen["name"], ellen["path"], ellen["element"], ellen["rarity"], ellen["cone"]) == ("Ellen", "Attack", "Ice", 5, "14119")
    assert data["discs"]["32541"] == ["32500", 5]


def test_resources_reject_a_changed_schema() -> None:
    raw = read("enka-store")
    with pytest.raises(SourceError):
        resources.validate(resources.normalize({k: {} for k in raw}))


def test_tables_are_read_whatever_their_columns_are_called(saved: dict[str, Any]) -> None:
    """The source scrambles the names of the columns with each version."""
    raw = read("zenlessdata")

    def rename(value: Any) -> Any:
        if isinstance(value, dict):
            return {f"X{k[::-1]}": rename(v) for k, v in value.items()}
        return [rename(v) for v in value] if isinstance(value, list) else value

    for module in (builds, upgrades):
        name = module.__name__.rsplit(".", 1)[1]
        renamed = {t: [rename(row) for row in tables.unwrap(raw["tables"][t], t)] for t in module.KNOWN}
        assert module.normalize(renamed, raw["text"]) == saved[name]


def test_builds_come_from_the_game(files: dict[str, Any]) -> None:
    ellen = files["builds"]["1191"]
    assert ellen["sets"][0] == ["32500", "31000"]
    assert ellen["mains"] == {"4": ["21103", "20103"], "5": ["31703", "12102"], "6": ["12102"]}
    assert ellen["partners"] == {"specialties": [], "attribute": True, "camp": True, "defensive": False}
    gear, sets = files["gear"], files["roster"]["sets"]
    for b in files["builds"].values():
        assert all(s in sets for pair in b.get("sets", []) for s in pair)
        assert all(p in gear["properties"] for p in [*b.get("subs", []), *(x for main in b.get("mains", {}).values() for x in main)])


def test_every_tag_is_a_part_of_the_story(files: dict[str, Any], caplog: pytest.LogCaptureFixture) -> None:
    spoilers, points = load("spoilers"), {p["id"] for p in files["progress"]["points"]}
    dataset.check_tags(spoilers, load("news"), points, lore.tags(load("entries")))
    assert caplog.text == ""
    roster = files["roster"]
    newest = dataset.notices.newest(files["progress"])
    assert {c["req"] for a, c in roster["characters"].items() if a not in spoilers["characters"]} <= {newest}
    assert [s["name"] for sid, s in roster["sets"].items() if sid not in spoilers["sets"]] == []
    tagged = [x["req"] for table in ("characters", "cones", "sets") for x in roster[table].values() if x.get("req")]
    assert len(tagged) > 50 and all(leaf in points for r in tagged for leaf in dataset.leaves(r))


def test_an_unknown_agent_stays_hidden_until_the_newest_story(saved: dict[str, Any]) -> None:
    data = copy.deepcopy(saved)
    data["resources"]["agents"]["1999"] = {**data["resources"]["agents"]["1191"], "name": "Somebody"}
    roster = GAME.server.build(data, load)["roster"]["characters"]
    assert roster["1999"]["req"] == dataset.notices.newest(data["quests"])


def test_works_without_any_source() -> None:
    files = GAME.server.build({}, load)
    assert files["roster"]["characters"] == {} and files["upgrades"] is None and files["news"] is None and files["activities"] == []
    assert files["progress"]["points"] and files["banners"] and files["rates"]


def test_names_alone_are_enough_for_a_roster(saved: dict[str, Any]) -> None:
    files = GAME.server.build({"resources": saved["resources"]}, load)
    assert files["roster"]["characters"]["1191"]["name"] == "Ellen" and files["upgrades"] is None


def test_upgrade_costs(files: dict[str, Any]) -> None:
    up = files["upgrades"]
    # From level 1 to 60, for an agent and for an S-Rank W-Engine.
    assert sum(up["exp"]) == 900_000 and sum(up["coneExp"]["5"]) == 599_950
    assert "1191" in up["characters"]


def test_showcase_is_normalized() -> None:
    data = account.enka(read("showcase-made-up")).data
    assert (data["uid"], data["level"], [c["id"] for c in data["characters"]]) == ("1500000001", 47, ["1191", "1011", "1031"])
    ellen = data["characters"][0]
    assert (ellen["level"], ellen["ascension"], ellen["eidolon"], ellen["core"]) == (60, 5, 1, 6)
    assert ellen["cone"] == {"id": "14119", "level": 60, "ascension": 5, "rank": 1}
    assert ellen["discs"][0] == {"id": "32541", "slot": 1, "level": 15, "main": ["11103", 550],
                                 "subs": [["20103", 240, 3], ["21103", 480, 3], ["12102", 300, 2], ["23203", 9, 1]]}


def test_an_empty_showcase_is_not_an_error_and_a_changed_one_is() -> None:
    raw = read("showcase-made-up")
    del raw["PlayerInfo"]["ShowcaseDetail"]
    assert account.enka(raw).data["characters"] == []
    broken = read("showcase-made-up")
    del broken["PlayerInfo"]["ShowcaseDetail"]["AvatarList"][0]["Level"]
    for value in ({}, broken):
        with pytest.raises(AccountError) as e:
            account.enka(value)
        assert e.value.code == "changed"


@pytest.mark.parametrize(("status", "code"), [(400, "invalid_id"), (404, "not_found"), (424, "maintenance"), (429, "rate_limited"), (500, "unavailable")])
def test_lookup_failures_are_told_apart(status: int, code: str) -> None:
    async def run() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(status))) as client:
            await account.lookup(client, "1500000001")

    with pytest.raises(AccountError) as e:
        asyncio.run(run())
    assert e.value.code == code


def test_news_dates(files: dict[str, Any]) -> None:
    data = files["news"]
    calendar = {e["name"]["text"]: e for e in data["calendar"]}
    # Server time is UTC+1 in Europe, and the update began at 06:00 UTC+8 and took five hours.
    assert (data["version"], files["roster"]["gameVersion"]) == ("3.4", "3.4")
    dream = calendar["Lost in a Theatrical Dream"]
    assert (dream["from"], dream["to"], dream["level"]) == ("2026-12-02T03:00:00Z", "2027-01-12T02:59:00Z", 20)
    assert calendar["Operation Maximum Decibels"]["from"] == "2026-12-23T09:00:00Z"
    assert calendar["Potential Hypothesis: Thundering Feather"]["to"] == "2027-01-12T21:59:00Z"  # 05:59 UTC+8 the day after.


def test_news_never_sells(saved: dict[str, Any], files: dict[str, Any]) -> None:
    text = json.dumps(files["news"], ensure_ascii=False).lower()
    assert "1359" in {i["id"] for i in saved["news"]["items"]}
    assert [w for w in ("monochrome", "city fund", "top-up", "thank-you gift", "purchas", "discount") if w in text] == []


def test_news_hides_the_story(files: dict[str, Any]) -> None:
    last = dataset.notices.newest(files["progress"])
    shown = json.dumps([x for i in files["news"]["items"] for x in [i["title"], *i["blocks"]] if not x.get("req") and not x.get("refs")], ensure_ascii=False)
    assert last in json.dumps(files["news"]) and "Reach Inter-Knot Lv. 20" in shown
    assert [n for n in ("Finality", "Lindverne", "Roscaelifer", "Kafka") if n in shown] == []


def test_channels_come_from_the_notices(files: dict[str, Any], saved: dict[str, Any]) -> None:
    found = [b for b in files["banners"] if "news" in b]
    assert {(*b.get("characters", []), *b.get("cones", [])) for b in found} == {("1601",), ("14160",), ("1661",), ("14166",)}
    # The ids written by hand stay, because players' choices are stored under them.
    assert {b["id"] for b in found} == {"b340-sunbringer", "b340-sunbringer-engine", "b340-robin", "b340-robin-engine"}
    assert all((b["from"], b["to"]) == ("2026-12-02T03:00:00Z", "2027-01-12T13:59:00Z") for b in found)
    # A channel the data doesn't know keeps its name behind the newest story, and an id that gives nothing away.
    data = copy.deepcopy(saved)
    del data["resources"]["agents"]["1601"]
    new = next(b for b in GAME.server.build(data, load)["banners"] if b.get("name") == "Sunbringer")
    assert new["req"] == dataset.notices.newest(data["quests"]) and "unbringer" not in new["id"]


def test_two_agents_in_one_sentence_and_a_second_phase() -> None:
    text = ("The Signal Search Event period is as follows: 2027/01/01 12:00 (server time) – 2027/01/12 14:59 (server time).",
            "the reception rate for the limited S-Rank Agents Soldier 0 - Anby (Electric - Attack) and Alice (Physical - Anomaly) are significantly boosted!")
    listing = {"retcode": 0, "data": {"timezone": 1, "pic_list": [], "list": [
        {"list": [{"ann_id": 1, "title": "V3.4 Limited-Time Channels II", "start_time": "2026-12-30 12:00:00", "end_time": "2027-01-12 14:59:59"}]}]}}
    data = news.normalize(listing, {"retcode": 0, "data": {"pic_list": [], "list": [{"ann_id": 1, "content": "".join(f"<p>{t}</p>" for t in text)}]}})
    assert [(w["name"], w["path"], w["from"], w["to"]) for w in warps.read(data)] == [
        ("Soldier 0 - Anby", "Attack", "2027-01-01T11:00:00Z", "2027-01-12T13:59:00Z"), ("Alice", "Anomaly", "2027-01-01T11:00:00Z", "2027-01-12T13:59:00Z")]


def test_news_rejects_a_changed_schema() -> None:
    raw = read("notices")
    del raw["list"]["data"]["list"][0]["list"][0]["end_time"]
    for listing, content in ((raw["list"], raw["content"]), (read("notices")["list"], {"retcode": 0})):
        with pytest.raises(SourceError):
            news.normalize(listing, content)


def test_no_account_is_sent_to_the_notice_board() -> None:
    assert news.QUERY["uid"] == "1" and "auth" not in json.dumps(news.QUERY)


def test_the_games_own_texts(files: dict[str, Any], saved: dict[str, Any]) -> None:
    found = {e["title"]: e for e in files["entries"]}
    assert "req" not in found["Anby"] and found["Anby"]["refs"] == ["char:1011"] and "req" not in found["The Long Queue"]
    assert found["Yixuan"]["req"] == "q40821" and found["Paper Swordsman"]["req"] == "q100302000"
    # Liner notes are split by when their discs open, so an early profile doesn't wait for the last one.
    assert sorted(str(e.get("req")) for e in files["entries"] if e["title"] == "Liner notes") == ["None", "q40821"]
    assert [b["c"][0]["v"] for b in found["Letters in drift bottles"]["blocks"] if b["t"] == "h"] == ["Bottle 1", "Bottle 2"]
    # What nobody placed isn't published at all, not even as something hidden.
    assert "ZQUNPLACED" not in str(files["entries"]) and "ZQUNWANTED" not in str(saved["lore"])
    with pytest.raises(SourceError):
        lore.validate(saved["lore"])


def test_texts_reject_a_changed_schema() -> None:
    raw = read("lore")
    with pytest.raises(SourceError):
        lore.normalize([{"A": 1}], raw["texts"])
