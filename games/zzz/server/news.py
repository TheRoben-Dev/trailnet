"""The game's notice board, and the channels on it. How notices are read is in games/shared/server/notices.py."""

from __future__ import annotations

from typing import Any

import httpx
from trailnet_shared import notices

API = "https://sg-announcement-static.hoyoverse.com/common/nap_global/announcement/api"
# The board is the same for everyone at this level. It wants some uid, and 1 belongs to nobody.
QUERY = {
    "game": "nap", "game_biz": "nap_global", "bundle_id": "nap_global", "platform": "pc", "lang": "en",
    "region": "prod_gf_eu", "level": "60", "uid": "1",
}


def fetch(client: httpx.Client, _: dict[str, Any] | None) -> dict[str, Any]:
    return notices.fetch(client, API, QUERY)
