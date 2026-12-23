"""Reads the client's tables from ZenlessData. Their column names are scrambled anew in every version, so a column is
found by known rows instead: values that have been the same since the game came out."""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any

import httpx

from trailnet.games import SourceError

RAW = "https://raw.githubusercontent.com/malu-no996/ZenlessData/master"
SITE = "https://github.com/malu-no996/ZenlessData"
TEXT = "TextMap/TextMap_ENTemplateTb.json"
Row = dict[str, Any]


def path(table: str) -> str:
    return f"FileCfg/{table}.json"


def stamps(client: httpx.Client, paths: Iterable[str]) -> dict[str, str]:
    """What each file's content is now, without downloading it."""
    out = {}
    for p in paths:
        response = client.head(f"{RAW}/{p}")
        response.raise_for_status()
        out[p] = response.headers.get("etag", "").removeprefix("W/")
    return out


def current(previous: dict[str, Any] | None, now: dict[str, str], schema: int) -> bool:
    return bool(previous and previous.get("stamps") == now and all(now.values()) and previous.get("schema") == schema)


def get(client: httpx.Client, p: str) -> Any:
    response = client.get(f"{RAW}/{p}", timeout=180)
    response.raise_for_status()
    return response.json()


def rows(client: httpx.Client, table: str) -> list[Row]:
    return unwrap(get(client, path(table)), table)


def unwrap(value: Any, table: str) -> list[Row]:
    """A table is one list under a scrambled name."""
    lists = [v for v in value.values() if isinstance(v, list)] if isinstance(value, dict) else []
    if len(lists) != 1 or not lists[0]:
        raise SourceError(f"{table} isn't a table any more")
    result: list[Row] = lists[0]
    return result


def flat(value: Any) -> Any:
    """Inner records have scrambled names too, so they become lists in the order of their columns."""
    if isinstance(value, dict):
        return [flat(v) for v in value.values()]
    return [flat(v) for v in value] if isinstance(value, list) else value


def columns(table: list[Row], known: list[Row]) -> list[Row]:
    """Every row with readable names. `known` has rows as they should come out, and together they have to single out each column."""
    plain = [{k: flat(v) for k, v in r.items()} for r in table]
    found: dict[str, set[str]] = {}
    for want in known:
        hits = [r for r in plain if all(any(same(v, w) for v in r.values()) for w in want.values())]
        if len(hits) != 1:
            raise SourceError(f"unexpected schema: {len(hits)} rows look like {want}")
        for name, value in want.items():
            fits = {k for k, v in hits[0].items() if same(v, value)}
            found[name] = found.get(name, fits) & fits
    for name, keys in found.items():
        if not keys or any(len({repr(r.get(k)) for k in keys}) > 1 for r in plain):
            raise SourceError(f"unexpected schema: {len(keys)} columns could be {name}")
    pick = {name: min(keys) for name, keys in found.items()}
    return [{name: r.get(key) for name, key in pick.items()} for r in plain]


def same(a: Any, b: Any) -> bool:
    return type(a) is type(b) and a == b


def materials(cost: list[list[int]]) -> list[list[Any]]:
    return [[str(c[0]), c[1]] for c in cost if c[1]]
