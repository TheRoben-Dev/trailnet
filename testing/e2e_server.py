"""The real server with saved data and no network, for browser tests.

    python testing/e2e_server.py PORT             saved fixtures and the test game, thrown away afterwards
    python testing/e2e_server.py PORT STATE_DIR   an existing state directory, with the made-up showcase
"""

from __future__ import annotations

import importlib
import json
import os
import sys
import tempfile
from pathlib import Path
from types import ModuleType

ROOT = Path(__file__).resolve().parents[1]
# The module with each game's saved data. The made-up showcase is next to it.
SAVED = {"hsr": "saved", "zzz": "zzz_saved", "rdr2": "rdr2_saved", "fortnite": "fortnite_saved", "warframe": "warframe_saved", "nms": "nms_saved",
         "gtavi": "gtavi_saved", "ark": "ark_saved", "gtav": "gtav_saved", "destiny2": "destiny2_saved", "stardew": "stardew_saved", "skyrim": "skyrim_saved"}
VENV = ROOT / ".venv/bin/python"
if VENV.exists() and Path(sys.prefix) != ROOT / ".venv":
    os.execv(VENV, [str(VENV), *sys.argv])
sys.path.insert(0, str(ROOT / "server"))


def stub_lookup(account: ModuleType, showcase: dict[str, object]) -> None:
    """A UID from 700000002 to 700000005 gets an answer of its own, and any other the made-up showcase."""
    empty = {"ttl": 60, "detailInfo": {"uid": 700000002, "level": 30}, "PlayerInfo": {"SocialDetail": {"ProfileDetail": {"Uid": 700000002, "Level": 30}}}}
    failures = {"700000003": ("not_found", 404, 300), "700000004": ("unavailable", 502, 120), "700000005": ("rate_limited", 429, 120)}

    async def get(client: object, url: str) -> dict[str, object]:
        uid = url.rsplit("/", 1)[1]
        if uid in failures:
            raise account.AccountError(*failures[uid])
        return empty if uid == "700000002" else showcase

    account.get = get


def stub_keyed(account: ModuleType, saved: ModuleType) -> None:
    """The key `made-up-key` works. `hermit` doesn't share their stats, and any other name gets the invented player."""
    async def get(client: object, url: str, key: str) -> dict[str, object]:
        if key != "made-up-key":
            raise account.AccountError("bad_key", 409, 5)
        if "name=hermit" in url:
            raise account.AccountError("private", 403, 60)
        return saved.player(url)

    account.get = get


def stub_game_servers(live: ModuleType, account: ModuleType, saved: ModuleType) -> None:
    """The account id of 24 zeros doesn't exist, and any other gets the invented player."""
    async def running(client: object) -> dict[str, object]:
        return saved.world()

    async def get(client: object, url: str) -> dict[str, object]:
        if url.endswith("0" * 24):
            raise account.AccountError("not_found", 404, 60)
        return saved.profile()

    live.get, account.get = running, get


def stub_steam(steam: ModuleType, profile: str) -> None:
    """`nobody` doesn't exist, `hermit` is private, and any other name gets the made-up profile."""
    failures = {"nobody": ("not_found", 404, 60), "hermit": ("private", 403, 60)}

    async def get(client: object, app: int, who: str) -> str:
        if who in failures:
            raise steam.AccountError(*failures[who])
        return profile

    steam.get = get


def main() -> None:
    port = int(sys.argv[1])
    state = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(tempfile.mkdtemp(prefix="trailnet-e2e-"))
    os.environ["TRAILNET_STATE"] = str(state)
    if len(sys.argv) <= 2:
        games_dir = state / "games"
        games_dir.mkdir()
        for name in SAVED:
            (games_dir / name).symlink_to(ROOT / "games" / name)
        (games_dir / "lanternfall").symlink_to(ROOT / "testing/games/lanternfall")
        os.environ["TRAILNET_GAMES"] = str(games_dir)
        os.environ.setdefault("TRAILNET_STATIC", str(ROOT / "web/dist-e2e"))
    import uvicorn
    from trailnet import app, push, steam
    from trailnet.config import Config
    from trailnet.db import migrate
    from trailnet.files import now_iso, write_json
    from trailnet.games import load_games
    from trailnet.sync import publish

    config = Config.load()
    migrate(config.db)
    games = load_games(config.games)
    for game in games:
        if game.id not in SAVED:
            continue
        tests = ROOT / "games" / game.id / "server/tests"
        sys.path.insert(0, str(tests))
        if len(sys.argv) <= 2:
            root = config.data / "sources" / game.id
            for name, value in importlib.import_module(SAVED[game.id]).inputs(game).items():
                write_json(root / f"{name}.json", value)
            stamp = {"ok": True, "error": None, "syncedAt": now_iso(), "checkedAt": now_iso()}
            write_json(root / "status.json", {s.name: stamp for s in game.server.sources})
        if game.server.account:
            account = sys.modules[game.server.account.__module__]
            saved = importlib.import_module(SAVED[game.id])
            if hasattr(saved, "stub"):  # A service with a form of its own brings its own.
                assert game.server.live
                saved.stub(sys.modules[game.server.live.__module__], account)
                continue
            if game.server.live:
                stub_game_servers(sys.modules[game.server.live.__module__], account, saved)
                continue
            if game.server.account_key:
                stub_keyed(account, saved)
                continue
            stub_lookup(account, json.loads((tests / "fixtures/showcase-made-up.json").read_text()))
    stub_steam(steam, (ROOT / "server/tests/fixtures/steam-made-up.xml").read_text())
    if not publish(config, games):
        raise SystemExit("the fixtures could not be published")

    async def send(*_: object) -> None:
        """Browser tests must never reach a real push service."""

    push.Sender.send = send
    app.load_games = lambda _: games  # The app must use the module whose lookups were replaced above.
    uvicorn.run(app.create_app(config), host="127.0.0.1", port=port, log_level="warning")


if __name__ == "__main__":
    main()
