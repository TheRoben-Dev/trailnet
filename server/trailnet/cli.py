"""Command line entry point: `trailnet serve|migrate|sync|publish|check|reset-pin`."""

from __future__ import annotations

import argparse
import json
import logging
import sys

from .config import Config


def check(config: Config) -> int:
    """Validates modules, content and guides without a network. CI and every image build run this."""
    from .files import dumps
    from .games import load_game
    from .sync import build_game

    failed = False
    for path in sorted(p.parent for p in config.games.glob("*/game.json")):
        try:
            game = load_game(path)
            problems = _Problems()
            logger = logging.getLogger("trailnet.sync")
            logger.addHandler(problems)
            try:
                files = build_game(config, game)
                dumps(files)
            finally:
                logger.removeHandler(problems)
            for message in problems.messages:
                failed = True
                print(f"FAIL {game.id}: {message}")
            counts = f"{len(files['guides']['guides'])} guides, {len(files['lore']['stories'])} written stories"
            print(f"ok   {game.id}: {len(files['progress']['points'])} points, {counts}")
        except Exception as error:
            failed = True
            print(f"FAIL {path.name}: {type(error).__name__}: {error}")
    return 1 if failed else 0


def reset_pin(config: Config, name: str) -> int:
    from .db import Store
    from .signin import SignIn, SignInError

    signin = SignIn(Store(config.db))
    try:
        found, pin = signin.reset_pin(name)
    except SignInError as error:
        print({
            "accounts_off": "This server has no accounts yet, so nothing needs a PIN.",
            "name_taken": f"Several accounts are called {name}.",
            "no_profile": f"No account is called {name}. There are: {', '.join(a['name'] for a in signin.accounts())}.",
        }.get(error.code, error.code), file=sys.stderr)
        return 1
    print(f"The new PIN for {found} is {pin}. Change it in the app, under Settings.")
    return 0


class _Problems(logging.Handler):
    def __init__(self) -> None:
        super().__init__(logging.ERROR)
        self.messages: list[str] = []

    def emit(self, record: logging.LogRecord) -> None:
        self.messages.append(record.getMessage())


def main() -> int:
    parser = argparse.ArgumentParser(prog="trailnet")
    commands = parser.add_subparsers(dest="command", required=True)
    serve = commands.add_parser("serve", help="run the web app")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8420)
    commands.add_parser("migrate", help="bring the profile database to this version's schema")
    commands.add_parser("sync", help="fetch every source, then publish")
    commands.add_parser("publish", help="rebuild the published data without a network")
    commands.add_parser("check", help="validate game modules and content")
    reset = commands.add_parser("reset-pin", help="give an account a new PIN, when the admin can't")
    reset.add_argument("name")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)
    config = Config.load()

    if args.command == "serve":
        import uvicorn

        from .app import create_app

        uvicorn.run(create_app(config), host=args.host, port=args.port, access_log=False, server_header=False)
        return 0
    if args.command == "migrate":
        from .db import migrate

        before, after = migrate(config.db)
        print(json.dumps({"from": before, "to": after}))
        return 0
    if args.command == "reset-pin":
        return reset_pin(config, args.name)
    if args.command == "check":
        return check(config)
    from .sync import publish, run

    return 0 if (run(config) if args.command == "sync" else publish(config)) else 1


if __name__ == "__main__":
    sys.exit(main())
