from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

import httpx
import pytest

from trailnet import steam
from trailnet.games import AccountError

STEAM = (Path(__file__).parent / "fixtures/steam-made-up.xml").read_text("utf-8")


def test_steam_achievements() -> None:
    data = steam.read(STEAM)
    assert data["achievements"]["achievement1"] == "2023-11-15" and "achievement6" not in data["achievements"]
    assert "made-up" not in str(data) and "7656" not in str(data)


@pytest.mark.parametrize(("text", "code"), [
    ('<?xml version="1.0"?><response><error><![CDATA[The specified profile could not be found.]]></error></response>', "not_found"),
    ("<playerstats><error>This profile is private.</error></playerstats>", "private"),
    ("<playerstats><privacyState>friendsonly</privacyState><visibilityState>1</visibilityState></playerstats>", "private"),
    ("<!DOCTYPE html><html><body>No stats are available at this time.</body></html>", "private"),
    ("<!DOCTYPE html><html><body>Sign in</body></html>", "unavailable"),
    ("<html><body>Sign in<br></body></html>", "private"),
    ('<!DOCTYPE x [<!ENTITY a "b">]><playerstats>&a;</playerstats>', "unavailable"),
])
def test_steam_refusals(text: str, code: str) -> None:
    with pytest.raises(AccountError) as error:
        steam.read(text)
    assert error.value.code == code


def test_steam_addresses_and_failures() -> None:
    assert steam.address(1174180, "76561190000000000") == "https://steamcommunity.com/profiles/76561190000000000/stats/1174180/"
    assert steam.address(1174180, "made-up") == "https://steamcommunity.com/id/made-up/stats/1174180/"

    async def ask(status: int, text: str = "") -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(status, text=text))) as client:
            return await steam.lookup(client, "made-up", 1174180)

    for status, code in ((429, "rate_limited"), (503, "unavailable")):
        with pytest.raises(AccountError) as error:
            asyncio.run(ask(status))
        assert error.value.code == code
    assert asyncio.run(ask(200, STEAM)).data["source"]["label"] == "Steam"


@pytest.mark.parametrize(("target", "code"), [
    ("https://steamcommunity.com/id/made-up/stats/MadeUp", None), ("https://example.com/", "unavailable"), ("/id/made-up/stats/480/", "unavailable"),
])
def test_a_game_with_a_name_in_its_address_still_answers_as_xml(target: str, code: str | None) -> None:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        assert request.url.host == "steamcommunity.com" and request.url.params["xml"] == "1"
        return httpx.Response(200, text=STEAM) if "MadeUp" in str(request.url) else httpx.Response(302, headers={"Location": target})

    async def ask() -> Any:
        async with httpx.AsyncClient(transport=httpx.MockTransport(answer)) as client:
            return await steam.lookup(client, "made-up", 480)

    if code is None:
        assert "achievement1" in asyncio.run(ask()).data["achievements"] and len(asked) == 2
    else:
        with pytest.raises(AccountError) as error:
            asyncio.run(ask())
        assert error.value.code == code and len(asked) <= 3


def test_a_date_steam_does_not_know_is_left_out() -> None:
    one = '<achievement closed="1"><apiname>{}</apiname><unlockTimestamp>{}</unlockTimestamp></achievement>'
    text = f"<playerstats><achievements>{one.format('OLD', 1)}{one.format('NEW', 1700086400)}</achievements></playerstats>"
    assert steam.read(text)["achievements"] == {"old": None, "new": "2023-11-15"}
