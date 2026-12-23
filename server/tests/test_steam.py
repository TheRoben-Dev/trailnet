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
