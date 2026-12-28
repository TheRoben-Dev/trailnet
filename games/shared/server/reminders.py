"""What a player can be reminded of: events about to end, endgame resets, and banners they marked."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from trailnet.games import Player, Reminder


@dataclass(frozen=True)
class Words:
    """`base` is the address of the game's pages. `skip` is the kind of notice that banners have reminders of their own for."""

    base: str
    banner: str
    skip: str


def reminders(files: dict[str, Any], player: Player, words: Words) -> list[Reminder]:
    return [*dated(files, player, words), *banners(files, player, words)]


def moment(text: str) -> datetime:
    return datetime.fromisoformat(text)


def dated(files: dict[str, Any], player: Player, words: Words) -> list[Reminder]:
    """The endgame cycle that runs now comes from its own source, later ones from the version notes. Both name the same day."""
    news = files.get("news") or {"calendar": [], "items": [], "serverOffset": 1}
    modes = {a["name"]: a for a in files.get("activities") or [] if a["kind"] == "endgame"}
    out: dict[str, Reminder] = {}

    def reset(mode: dict[str, Any], at: datetime) -> None:
        if player.see(mode["req"]):
            out[f"{mode['id']}/{at:%Y-%m-%d}"] = Reminder(f"endgame/{mode['id']}", "endgame", mode["name"], "resets", at, f"{words.base}/news")

    for mode in modes.values():
        reset(mode, moment(mode["to"]) - timedelta(hours=news["serverOffset"]))  # Kept as the server's own time.
    level = player.facts.get("level")
    kinds = {i["id"]: i["kind"] for i in news["items"]}
    for e in news["calendar"]:
        if not e["to"] or kinds.get(e["news"]) == words.skip:
            continue
        name = e["name"]["text"]
        if mode := next((m for n, m in modes.items() if name.startswith(n)), None):
            reset(mode, moment(e["to"]))
            continue
        if isinstance(level, int) and level < e.get("level", 0):
            continue
        safe = player.see(e["name"].get("req")) and all(may_see(r, files["roster"], player) for r in e["name"].get("refs", []))
        out[f"{e['news']}/{name}"] = Reminder(
            f"event/{e['news']}/{name}", "events", name if safe else "An event beyond your trail", "ends", moment(e["to"]), f"{words.base}/news/{e['news']}")
    return list(out.values())


def banners(files: dict[str, Any], player: Player, words: Words) -> list[Reminder]:
    out = []
    for b in files.get("banners") or []:
        # A warp in the pull planner counts as marked, until the player says otherwise.
        if player.facts.get(f"remind/banner/{b['id']}", f"plan/goal/{b['id']}" in player.facts) is not True:
            continue
        name = f"The {words.banner} for {who}" if (who := banner_name(b, files["roster"], player)) else f"A {words.banner} you marked"
        for verb, at in (("starts", b["from"]), ("ends", b["to"])):
            if at:  # Some collaborations have no end date.
                out.append(Reminder(f"warp/{b['id']}/{verb}", "banners", name, verb, moment(at), f"{words.base}/warps", starts=verb == "starts"))
    return out


def banner_name(b: dict[str, Any], roster: dict[str, Any], player: Player) -> str | None:
    """None if it's hidden. What our data doesn't have yet comes with a name and a rule of its own."""
    for kind, table in (("char", "characters"), ("cone", "cones")):
        if ids := b.get(table):
            return str(roster[table][ids[0]]["name"]) if may_see(f"{kind}:{ids[0]}", roster, player) else None
    return str(b["name"]) if b.get("name") and b.get("req") and player.see(b["req"], "roster") else None


def may_see(ref: str, roster: dict[str, Any], player: Player) -> bool:
    """As in web/view.ts: what the player owns is never a spoiler. Here, gear from an import counts only by its own rule."""
    kind, _, key = ref.partition(":")
    table, scope = {"char": ("characters", "roster"), "cone": ("cones", "roster"), "set": ("sets", "story")}[kind]
    entry = roster[table].get(key)
    if entry is None:
        return False
    owned = kind == "char" and (f"own/{key}" in player.facts or f"show/{key}" in player.facts)
    return owned or player.see(entry.get("req"), scope)
