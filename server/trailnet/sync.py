"""Sync sources, then publish versioned JSON.

data/sources/<game>/<source>.json   last good normalized data for each source
data/sources/<game>/status.json     when each source was last checked and what went wrong
data/published/v<N>/index.json      points at the current files of every game
data/published/v<N>/<game>/<hash>/  immutable published files

The published directory is versioned by format, so a rolled back app never reads newer files.
"""

from __future__ import annotations

import gzip
import hashlib
import logging
import shutil
import time
from collections.abc import Callable
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

import httpx
import yaml

from . import achievements
from .config import Config
from .files import dumps, now_iso, read_json, write_bytes, write_json
from .games import Game, load_games
from .guides import compile_guides
from .lore import compile_lore

log = logging.getLogger("trailnet.sync")
FORMAT = 1
TEXTS = "texts"  # The game's own lore texts. They are large and rarely change, so they have a version of their own.
KEEP_VERSIONS = 3
MAX_ASSET = 8_000_000
KEEP_ASSETS = 14 * 86400
PASSING = {429, 500, 502, 503, 504}  # Often gone a moment later.
WAITS = (2.0, 8.0, 20.0)  # Seconds before each new try, unless the service names its own.
PATIENCE = 90.0  # Seconds spent waiting for one host in a whole sync. The host tool stops a sync after 15 minutes.


def published_root(data: Path) -> Path:
    return data / "published" / f"v{FORMAT}"


class Patient(httpx.BaseTransport):
    """Asks again when a service is briefly overloaded or broken. When it wants a longer wait than there is patience
    for, its answer stands, and the next sync tries again."""

    def __init__(self, inner: httpx.BaseTransport, sleep: Callable[[float], None] = time.sleep):
        self.inner, self.sleep = inner, sleep
        self.left: dict[str, float] = {}

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        host = request.url.host
        for usual in WAITS:
            response = self.inner.handle_request(request)
            if response.status_code not in PASSING or request.method not in {"GET", "HEAD"}:
                return response
            wait, left = max(usual, asked_wait(response)), self.left.get(host, PATIENCE)
            if wait > left:
                log.warning("%s answered %s and needs %.0f s, not waiting", host, response.status_code, wait)
                return response
            response.close()
            self.left[host] = left - wait
            log.info("%s answered %s, trying again in %.0f s", host, response.status_code, wait)
            self.sleep(wait)
        return self.inner.handle_request(request)

    def close(self) -> None:
        self.inner.close()


def asked_wait(response: httpx.Response) -> float:
    """Seconds from Retry-After, which holds a number or a date. 0 without a usable one."""
    value = response.headers.get("retry-after", "").strip()
    if value.isdecimal():
        return float(value)
    try:
        return max(0.0, parsedate_to_datetime(value).timestamp() - time.time())
    except ValueError:
        return 0.0


def http_client(config: Config) -> httpx.Client:
    return httpx.Client(
        headers={"User-Agent": config.user_agent},
        timeout=httpx.Timeout(60, connect=15),
        follow_redirects=True,
        transport=Patient(httpx.HTTPTransport(retries=2)),
    )


def sync_game(config: Config, game: Game, client: httpx.Client) -> bool:
    root = config.data / "sources" / game.id
    status = read_json(root / "status.json", {})
    healthy = True
    for source in game.server.sources:
        entry = dict(status.get(source.name, {}))
        entry["checkedAt"] = now_iso()
        previous = read_json(root / f"{source.name}.json")
        try:
            fresh = source.fetch(client, previous)
            source.validate(fresh)
            write_json(root / f"{source.name}.json", fresh)
            entry.update(syncedAt=entry["checkedAt"], ok=True, error=None)
            log.info("%s/%s synced", game.id, source.name)
        except Exception as error:
            healthy = False
            kind = type(error).__name__
            entry.update(ok=False, error=f"{kind}: {error}"[:300])
            log.error(
                "%s/%s failed, %s: %s: %s",
                game.id, source.name, "keeping last good data" if previous else "no earlier data", kind, error,
            )
        status[source.name] = entry
        write_json(root / "status.json", status)
    return healthy


def sync_assets(config: Config, game: Game, client: httpx.Client) -> None:
    """Download images named by the module. Files are addressed by neutral ids, never by a name."""
    if game.server.assets is None:
        return
    root = config.data / "assets" / game.id
    inputs = {s.name: read_json(config.data / "sources" / game.id / f"{s.name}.json", {}) for s in game.server.sources}
    wanted, failed = game.server.assets(inputs), 0
    if game.server.prune and wanted:
        _prune_assets(root, set(wanted))
    for name, url in wanted.items():
        target = root / name
        if target.exists() or ".." in name:
            continue
        try:
            response = client.get(url)
            response.raise_for_status()
            kind = response.headers.get("content-type", "")
            if not kind.startswith("image/") or len(response.content) > MAX_ASSET:
                raise ValueError(f"unexpected {kind}, {len(response.content)} bytes")
            write_bytes(target, response.content)
        except Exception as error:
            failed += 1
            log.warning("%s asset %s failed: %s", game.id, name, error)
            if failed >= 10:
                log.error("%s: too many asset failures, trying again at the next sync", game.id)
                return


def _prune_assets(root: Path, wanted: set[str]) -> None:
    """Deletes images nobody names any more. A device may still show an older copy of the data, so they stay for a while."""
    for path in root.rglob("*"):
        if path.is_file() and path.relative_to(root).as_posix() not in wanted and time.time() - path.stat().st_mtime > KEEP_ASSETS:
            path.unlink()


def content_reader(config: Config, game: Game) -> tuple[Callable[[str], Any], dict[str, str]]:
    """Repo content with the optional server-side file on top. Returns the reader and what was overridden."""
    used: dict[str, str] = {}

    def load(name: str) -> Any:
        base = yaml.safe_load((game.content / f"{name}.yaml").read_text("utf-8"))
        local = config.overrides / game.id / f"{name}.yaml"
        if local.is_file():
            try:
                extra = yaml.safe_load(local.read_text("utf-8"))
                if type(extra) is not type(base):
                    raise ValueError(f"expected a {type(base).__name__}")
            except Exception as error:
                log.error("local override %s ignored: %s", local, error)
                used[name] = "invalid"
                return base
            used[name] = "local"
            return merge(base, extra)
        return base

    return load, used


def merge(base: Any, extra: Any) -> Any:
    if isinstance(base, dict) and isinstance(extra, dict):
        return {**base, **{k: merge(base[k], v) if k in base else mark(v) for k, v in extra.items()}}
    return mark(extra)


def mark(value: Any) -> Any:
    """Objects that came from the server's local file carry a flag that the UI shows as a label."""
    if isinstance(value, dict):
        return {**value, "local": True}
    if isinstance(value, list):
        return [mark(v) for v in value]
    return value


def build_game(config: Config, game: Game) -> dict[str, Any]:
    root = config.data / "sources" / game.id
    inputs = {s.name: read_json(root / f"{s.name}.json") for s in game.server.sources}
    load, used = content_reader(config, game)
    files = game.server.build({k: v for k, v in inputs.items() if v is not None}, load)
    progress = files.setdefault("progress", {"points": [], "chapters": []})
    points = {p["id"] for p in progress["points"]}
    if "achievements" in files:
        for problem in achievements.problems(files["achievements"], points):
            log.error("%s achievement %s", game.id, problem)
    local_guides = config.overrides / game.id / "guides"
    guides, problems = compile_guides([game.content / "guides", local_guides], game.id, points, local_guides)
    for problem in problems:
        log.error("%s guide: %s", game.id, problem)
    files["guides"] = {"guides": guides}
    own = files.pop("entries", ())
    files["lore"], texts, problems = compile_lore(game.content / "lore", points, config.overrides / game.id / "lore", own)
    for problem in problems:
        log.error("%s lore: %s", game.id, problem)
    files["overrides"] = used
    if texts:
        files[TEXTS] = texts
    return files


def publish(config: Config, games: list[Game] | None = None) -> bool:
    root = published_root(config.data)
    index = read_json(root / "index.json", {"games": {}})
    games = load_games(config.games) if games is None else games
    healthy = True
    for game in games:
        status = read_json(config.data / "sources" / game.id / "status.json", {})
        sources = [
            {
                "name": s.name, "label": s.label, "url": s.url, "license": s.license,
                **status.get(s.name, {"ok": False, "error": None}),
            }
            for s in game.server.sources
        ]
        entry = index["games"].get(game.id, {})
        try:
            files = {name: dumps(value) for name, value in build_game(config, game).items()}
            texts = files.pop(TEXTS, None)
            digest = hashlib.sha256()
            for name in sorted(files):
                digest.update(name.encode() + b"\0" + files[name] + b"\0")
            version = digest.hexdigest()[:16]
            done: dict[str, Any] = {"version": version, "files": sorted(files), "publishedAt": now_iso(), "error": None}
            if texts is not None:
                stand = "t" + hashlib.sha256(texts).hexdigest()[:15]
                _write(root / game.id / stand, {TEXTS: texts})
                done[TEXTS] = stand
            _write(root / game.id / version, files)
            entry = done
            log.info("%s published %s", game.id, version)
        except Exception as error:
            healthy = False
            entry = {**entry, "error": f"{type(error).__name__}: {error}"[:300]}
            log.exception("%s could not be published, keeping the last good version", game.id)
        index["games"][game.id] = {**entry, "sources": sources}
    index["games"] = {k: v for k, v in index["games"].items() if k in {g.id for g in games}}
    index["generatedAt"] = now_iso()
    write_json(root / "index.json", index)
    for game in games:
        _prune(root / game.id, {index["games"][game.id].get(k) for k in ("version", TEXTS)})
    return healthy


def _write(target: Path, files: dict[str, bytes]) -> None:
    if (target / ".complete").exists() and all((target / f"{name}.json.gz").exists() for name in files):
        return
    for name, body in files.items():
        write_bytes(target / f"{name}.json", body)
        write_bytes(target / f"{name}.json.gz", gzip.compress(body, mtime=0))
    write_bytes(target / ".complete", b"")


def _prune(root: Path, current: set[str | None]) -> None:
    if not root.is_dir():
        return
    versions = sorted((p for p in root.iterdir() if p.is_dir()), key=lambda p: p.stat().st_mtime, reverse=True)
    for old in [p for p in versions if p.name not in current][KEEP_VERSIONS - 1 :]:
        shutil.rmtree(old, ignore_errors=True)


def run(config: Config) -> bool:
    """Publishes before it downloads images: on a new server those take minutes, and every page works without them."""
    games = load_games(config.games)
    healthy = True
    with http_client(config) as client:
        for game in games:
            try:
                healthy &= sync_game(config, game, client)
            except Exception:
                healthy = False
                log.exception("%s sync crashed", game.id)
        healthy &= publish(config, games)
        for game in games:
            try:
                sync_assets(config, game, client)
            except Exception:
                healthy = False
                log.exception("%s images crashed", game.id)
    return healthy
