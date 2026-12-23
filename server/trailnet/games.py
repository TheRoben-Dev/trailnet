"""Loads game modules. A module is a directory under games/ and the core knows only this interface."""

from __future__ import annotations

import importlib.util
import logging
import re
import sys
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import httpx

from .files import read_json

log = logging.getLogger("trailnet.games")
CAPABILITIES = {"roster", "build-check", "account-import", "pull-calculator", "farming", "upgrade-planner", "team-builder", "guides", "news", "progress"}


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


@dataclass(frozen=True)
class ServerModule:
    """`build` turns synced sources and repo content into the JSON files the web module reads."""

    build: Callable[[dict[str, dict[str, Any]], Callable[[str], Any]], dict[str, Any]]
    sources: list[Source] = field(default_factory=list)
    account: Callable[[httpx.AsyncClient, str], Awaitable[AccountResult]] | None = None
    account_id: str = r"[0-9]{1,20}"
    assets: Callable[[dict[str, Any]], dict[str, str]] | None = None


@dataclass(frozen=True)
class Game:
    id: str
    name: str
    path: Path
    manifest: dict[str, Any]
    server: ServerModule

    @property
    def content(self) -> Path:
        return self.path / "content"


def _load_server(path: Path, game: str) -> ServerModule:
    """Import games/<id>/server as its own package, so two modules can never shadow each other."""
    name = f"trailnet_game_{game.replace('-', '_')}"
    root = path / "server"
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
