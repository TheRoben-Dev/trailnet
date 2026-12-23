"""What the official servers run at today. Studio Wildcard changes it for events, in small files that the servers themselves read."""

from __future__ import annotations

import re
from typing import Any

import httpx

from trailnet.games import SourceError

BASE = "https://cdn2.arkdedicated.com/asa"
# Our name for each kind of server, and its file.
FILES = {"official": "dynamicconfig.ini", "small": "smalltribes_dynamicconfig.ini",
         "arkpocalypse": "arkpocalypse_dynamicconfig.ini", "conquest": "conquest_dynamicconfig.ini"}
KEYS = {"tame": "TamingSpeedMultiplier", "hatch": "EggHatchSpeedMultiplier", "grow": "BabyMatureSpeedMultiplier", "cuddle": "BabyCuddleIntervalMultiplier"}
Data = dict[str, Any]


def fetch(client: httpx.Client, _: Data | None) -> Data:
    out = {}
    for name, file in FILES.items():
        response = client.get(f"{BASE}/{file}")
        response.raise_for_status()
        out[name] = rates(response.text)
    return {"servers": out}


def rates(text: str) -> dict[str, float]:
    found = dict(re.findall(r"(?m)^\s*(\w+)\s*=\s*([\d.]+)\s*$", text))
    try:
        return {ours: float(found[theirs]) for ours, theirs in KEYS.items()}
    except (KeyError, ValueError) as error:
        raise SourceError(f"a server's rates have a new form: {error!r}") from error


def validate(data: Data) -> None:
    if not all(0.001 <= n <= 1000 for server in data["servers"].values() for n in server.values()):
        raise SourceError("a server's rates can't be right")


def merged(ours: list[Data], synced: Data) -> list[Data]:
    """content/rates.yaml names the servers. One that hasn't been read yet keeps the rates written there, or is left out without any."""
    known = [{**server, **synced.get("servers", {}).get(server["id"], {})} for server in ours]
    return [server for server in known if "tame" in server]
