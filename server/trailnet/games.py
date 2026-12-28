"""Loads game modules. A module is a directory under games/ and the core knows only this interface."""

from __future__ import annotations

import importlib.util
import logging
import re
import sys
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Any

import httpx

from .files import read_json

log = logging.getLogger("trailnet.games")
CAPABILITIES = {
    "roster", "build-check", "account-import", "pull-calculator", "pull-planner", "farming", "upgrade-planner", "team-builder",
    "guides", "lore", "news", "progress", "map", "checklist", "finder", "achievements",
    "drop-picker", "item-shop", "live", "mastery", "drops", "recipes", "recipe-planner", "portals", "bases",
    "creatures", "nursery", "garage", "calendar", "collection", "bundles", "villagers", "crops",
}

SHARED = "trailnet_shared"


class SourceError(Exception):
    """A source failed or no longer has the shape we expect. The last good data stays in use."""


class AccountError(Exception):
    """An account lookup that failed for a reason the player should see."""

    def __init__(self, code: str, status: int, retry_after: int | None = None):
        super().__init__(code)
        self.code, self.status, self.retry_after = code, status, retry_after


@dataclass(frozen=True)
class Source:
    """One upstream. `fetch` gets the previous result, so it can skip work when nothing changed."""

    name: str
    label: str
    url: str
    license: str
    fetch: Callable[[httpx.Client, dict[str, Any] | None], dict[str, Any]]
    validate: Callable[[dict[str, Any]], None]


@dataclass(frozen=True)
class AccountResult:
    data: dict[str, Any]
    ttl: int


class Player:
    """One profile's facts for one game, and what it may see. The same rules as `makeSee` in web/src/core/redact.ts."""

    def __init__(self, facts: dict[str, Any], progress: dict[str, Any], show: dict[str, bool]):
        self.facts, self.show = facts, show
        self.done = {p["id"] for p in progress["points"] if facts.get(f"q/{p['id']}") is True}

    def see(self, req: Any, scope: str = "story") -> bool:
        return req is None or self.show.get(scope, False) or self.met(req)

    def met(self, req: Any) -> bool:
        if isinstance(req, str):
            return req in self.done
        if isinstance(req, dict) and isinstance(req.get("all"), list):
            return bool(req["all"]) and all(self.met(r) for r in req["all"])
        return isinstance(req, dict) and isinstance(req.get("any"), list) and any(self.met(r) for r in req["any"])


@dataclass(frozen=True)
class Reminder:
    """Something with a date. `key` stays the same for the same thing, and `name` is shown as it is, so it can't be a spoiler."""

    key: str
    kind: str
    name: str
    verb: str
    at: datetime
    url: str
    starts: bool = False


@dataclass(frozen=True)
class ServerModule:
    """`build` turns synced sources and repo content into the JSON files the web module reads.

    With `account_key`, the lookup service wants a key of its own. The player enters it once in the app, and `account` and
    `live` get it as `key`.
    `live` is for what changes within minutes, such as missions that end. It's asked when somebody looks, and the core keeps the answer for its `ttl`.
    `prune` is for images that keep changing, such as a shop's: those no longer named are deleted after two weeks."""

    build: Callable[[dict[str, dict[str, Any]], Callable[[str], Any]], dict[str, Any]]
    sources: list[Source] = field(default_factory=list)
    account: Callable[..., Awaitable[AccountResult]] | None = None
    account_id: str = r"[0-9]{1,20}"
    account_key: bool = False
    live: Callable[..., Awaitable[AccountResult]] | None = None
    assets: Callable[[dict[str, Any]], dict[str, str]] | None = None
    prune: bool = False
    reminders: Callable[[dict[str, Any], Player], list[Reminder]] | None = None


@dataclass(frozen=True)
class Game:
    id: str
    name: str
    path: Path
    manifest: dict[str, Any]
    server: ServerModule

    @property
    def steam(self) -> tuple[int, ...]:
        """The game's app on Steam, or its apps when it's sold as several editions. With one, the core reads achievements from a public profile."""
        apps = self.manifest.get("steam", [])
        return tuple(apps) if isinstance(apps, list) else (apps,)

    @property
    def content(self) -> Path:
        return self.path / "content"


def _load_shared(root: Path) -> None:
    """Games may share code in games/shared/server, as the package `trailnet_shared`. Nothing in it runs before a game imports it."""
    loaded = sys.modules.get(SHARED)
    if not (root / "__init__.py").exists() or (loaded and loaded.__file__ == str(root / "__init__.py")):
        return
    for old in [m for m in sys.modules if m == SHARED or m.startswith(SHARED + ".")]:
        del sys.modules[old]
    spec = importlib.util.spec_from_file_location(SHARED, root / "__init__.py", submodule_search_locations=[str(root)])
    if spec is None or spec.loader is None:
        raise ImportError(f"{root} is not a package")
    package = importlib.util.module_from_spec(spec)
    sys.modules[SHARED] = package
    spec.loader.exec_module(package)


def _load_server(path: Path, game: str) -> ServerModule:
    """Import games/<id>/server as its own package, so two modules can never shadow each other."""
    name = f"trailnet_game_{game.replace('-', '_')}"
    root = path / "server"
    _load_shared(path.resolve().parent / "shared" / "server")
    for loaded in [m for m in sys.modules if m == name or m.startswith(name + ".")]:
        del sys.modules[loaded]
    spec = importlib.util.spec_from_file_location(
        name, root / "__init__.py", submodule_search_locations=[str(root)]
    )
    if spec is None or spec.loader is None:
        raise ImportError(f"{root} is not a package")
    package = importlib.util.module_from_spec(spec)
    sys.modules[name] = package
    spec.loader.exec_module(package)
    module = package.module
    if not isinstance(module, ServerModule):
        raise TypeError(f"{root} must export `module: ServerModule`")
    return module


def load_game(path: Path) -> Game:
    manifest = read_json(path / "game.json")
    if not isinstance(manifest, dict):
        raise ValueError(f"{path}/game.json is missing or not an object")
    game = manifest.get("id")
    if game != path.name or not re.fullmatch(r"[a-z][a-z0-9-]{1,30}", str(game)):
        raise ValueError(f"{path}: id must match the directory name")
    unknown = set(manifest.get("capabilities", [])) - CAPABILITIES
    if unknown:
        raise ValueError(f"{path}: unknown capabilities {sorted(unknown)}")
    apps = manifest.get("steam", [])
    if any(type(app) is not int for app in (apps if isinstance(apps, list) else [apps])):
        raise ValueError(f"{path}: steam must be the number of the game's app on Steam, or a list of them")
    return Game(str(game), str(manifest["name"]), path, manifest, _load_server(path, str(game)))


def load_games(root: Path) -> list[Game]:
    """Every module that loads. A broken one is logged and skipped so the others keep working."""
    games = []
    for path in sorted(p.parent for p in root.glob("*/game.json")):
        try:
            games.append(load_game(path))
        except Exception:
            log.exception("game module %s failed to load and is disabled", path.name)
    return games
