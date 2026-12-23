"""The real server with saved data and no network, for browser tests.

    python testing/e2e_server.py PORT             saved fixtures and the test game, thrown away afterwards
    python testing/e2e_server.py PORT STATE_DIR   an existing state directory, with the made-up showcase
"""

from __future__ import annotations

import json
import os
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "games/hsr/server/tests/fixtures"
VENV = ROOT / ".venv/bin/python"
if VENV.exists() and Path(sys.prefix) != ROOT / ".venv":
    os.execv(VENV, [str(VENV), *sys.argv])
sys.path.insert(0, str(ROOT / "server"))


def main() -> None:
    port = int(sys.argv[1])
    state = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(tempfile.mkdtemp(prefix="trailnet-e2e-"))
    os.environ["TRAILNET_STATE"] = str(state)
    if len(sys.argv) <= 2:
        games_dir = state / "games"
        games_dir.mkdir()
        (games_dir / "hsr").symlink_to(ROOT / "games/hsr")
        (games_dir / "lanternfall").symlink_to(ROOT / "testing/games/lanternfall")
        os.environ["TRAILNET_GAMES"] = str(games_dir)
        os.environ.setdefault("TRAILNET_STATIC", str(ROOT / "web/dist-e2e"))
    import uvicorn
    from trailnet import app, push
    from trailnet.config import Config
    from trailnet.db import migrate
    from trailnet.files import now_iso, write_json
    from trailnet.games import load_games
    from trailnet.sync import publish

    config = Config.load()
    migrate(config.db)
    games = load_games(config.games)
    hsr = next((g for g in games if g.id == "hsr"), None)
    if hsr:
        if len(sys.argv) <= 2:
            sys.path.insert(0, str(FIXTURES.parent))
            from saved import inputs

            root = config.data / "sources" / "hsr"
            for name, value in inputs(hsr).items():
                write_json(root / f"{name}.json", value)
            stamp = {"ok": True, "error": None, "syncedAt": now_iso(), "checkedAt": now_iso()}
            write_json(root / "status.json", {s.name: stamp for s in hsr.server.sources})
        account = sys.modules[hsr.server.account.__module__]
        AccountError = account.AccountError
        showcase = json.loads((FIXTURES / "showcase-made-up.json").read_text())

        async def get(client: object, url: str) -> dict[str, object]:
            uid = url.rsplit("/", 1)[1]
            if uid == "700000002":
                return {"detailInfo": {"uid": 700000002, "level": 30}, "ttl": 60}
            failures = {
                "700000003": ("not_found", 404, 300), "700000004": ("unavailable", 502, 120), "700000005": ("rate_limited", 429, 120),
            }
            if uid in failures:
                raise AccountError(*failures[uid])
            return showcase

        account.get = get
    if not publish(config, games):
        raise SystemExit("the fixtures could not be published")

    async def send(*_: object) -> None:
        """Browser tests must never reach a real push service."""

    push.Sender.send = send
    app.load_games = lambda _: games  # The app must use the module whose lookups were replaced above.
    uvicorn.run(app.create_app(config), host="127.0.0.1", port=port, log_level="warning")


if __name__ == "__main__":
    main()
