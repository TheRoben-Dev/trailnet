"""Achievements from a public Steam profile. Steam shows them to anyone as XML, without a key or a login."""

from __future__ import annotations

import re
from datetime import UTC, datetime
from xml.etree import ElementTree

import httpx

from .games import AccountError, AccountResult

NAME = r"[a-z0-9_.:-]{1,100}"  # What a fact's key may hold.
ID = r"[A-Za-z0-9_-]{2,32}"
MAX = 2_000_000


def address(app: int, who: str) -> str:
    kind = "profiles" if re.fullmatch(r"7656119\d{10}", who) else "id"
    return f"https://steamcommunity.com/{kind}/{who}/stats/{app}/"


async def get(client: httpx.AsyncClient, app: int, who: str) -> str:
    try:
        response = await client.get(address(app, who), params={"xml": "1", "l": "english"}, follow_redirects=True)
    except httpx.HTTPError as error:
        raise AccountError("unavailable", 502, 120) from error
    if response.status_code == 429:
        raise AccountError("rate_limited", 429, 300)
    if response.status_code != 200 or len(response.content) > MAX:
        raise AccountError("unavailable", 502, 120)
    return response.text


def read(text: str) -> dict[str, dict[str, str | None]]:
    """Only which achievements are done and when. The profile's name and picture are left out."""
    # Steam's answer has no document type. One would allow entities that grow without end.
    if "<!DOCTYPE" in text or "<!ENTITY" in text:
        raise AccountError("unavailable", 502, 300)
    try:
        root = ElementTree.fromstring(text)
    except ElementTree.ParseError as error:  # Steam answers with a web page when it has no XML to give.
        raise AccountError("private", 403, 60) from error
    problem = root.findtext("error") if root.tag == "response" else None
    if problem:
        raise AccountError("not_found" if "could not be found" in problem else "private", 404, 60)
    found = root.find("achievements")
    if root.tag != "playerstats" or found is None:
        raise AccountError("private", 403, 60)
    done: dict[str, str | None] = {}
    for a in found.iter("achievement"):
        name, at = a.findtext("apiname", "").strip().lower(), a.findtext("unlockTimestamp", "").strip()
        if a.get("closed") == "1" and re.fullmatch(NAME, name):
            done[name] = datetime.fromtimestamp(int(at), UTC).strftime("%Y-%m-%d") if at.isdigit() else None
    return {"achievements": done}


async def lookup(client: httpx.AsyncClient, who: str, app: int) -> AccountResult:
    data = read(await get(client, app, who))
    return AccountResult({**data, "source": {"label": "Steam", "url": address(app, who)}}, 300)
