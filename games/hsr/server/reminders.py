"""What a Star Rail player can be reminded of. The rules are in games/shared/server/reminders.py."""

from __future__ import annotations

from typing import Any

from trailnet_shared import reminders as shared

from trailnet.games import Player, Reminder

WORDS = shared.Words("/hsr", "warp", "Warp")


def reminders(files: dict[str, Any], player: Player) -> list[Reminder]:
    return shared.reminders(files, player, WORDS)
