"""Star Rail's notice board. How notices are read is in games/shared/server/notices.py."""

from __future__ import annotations

from typing import Any

import httpx
from trailnet_shared import notices
from trailnet_shared.notices import build, lines, newest, normalize, plain, validate

__all__ = ["build", "fetch", "lines", "newest", "normalize", "plain", "validate"]

API = "https://sg-hkrpg-api.hoyoverse.com/common/hkrpg_global/announcement/api"
# The board is the same for everyone at this level. It wants some uid, and 1 belongs to nobody.
QUERY = {
    "game": "hkrpg", "game_biz": "hkrpg_global", "bundle_id": "hkrpg_global", "platform": "pc", "lang": "en",
    "region": "prod_official_eur", "level": "80", "uid": "1",
}


def fetch(client: httpx.Client, _: dict[str, Any] | None) -> dict[str, Any]:
    return notices.fetch(client, API, QUERY)
