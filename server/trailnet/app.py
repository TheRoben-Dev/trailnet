"""The web app: static files, published data, profiles, account lookups and the updates page."""

from __future__ import annotations

import asyncio
import gzip
import logging
import mimetypes
import re
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from functools import lru_cache, partial
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import httpx
from starlette.applications import Starlette
from starlette.exceptions import HTTPException
from starlette.middleware import Middleware
from starlette.requests import Request
from starlette.responses import FileResponse, JSONResponse, Response
from starlette.routing import Route
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from . import steam
from .config import Config
from .db import MAX_NAME, Store
from .files import read_json, write_bytes
from .games import AccountError, AccountResult, Game, load_games
from .push import Gone, PushError, Sender, Target, new_key, valid_target
from .reminders import Reminders
from .signin import Account, SignIn, SignInError, Visitor
from .sync import published_root

log = logging.getLogger("trailnet.app")
MAX_BODY = 2_000_000
MAX_CACHED_ACCOUNTS = 200
ID = re.compile(r"[a-f0-9]{32}")
STEAM = "~steam"  # Not a possible game id.
LIVE = "~live"
COOKIE = "trailnet"
Lookup = Callable[[httpx.AsyncClient, str], Awaitable[AccountResult]]
Handler = Callable[[Request], Awaitable[Response]]
ANYONE, MEMBER, ADMIN = "anyone", "member", "admin"
IMMUTABLE = "public, max-age=31536000, immutable"


class Guard:
    """Rejects cross-site writes and oversized bodies, and sets security headers.

    A write needs the X-TrailNet header. A cross-site page can't send it without a CORS preflight, and
    this server never answers one. Origin and Sec-Fetch-Site are checked too, when the browser sends them.
    """

    def __init__(self, app: ASGIApp):
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        request = Request(scope)
        if request.method not in {"GET", "HEAD"}:
            origin = request.headers.get("origin")
            same = origin is None or origin.split("://", 1)[-1] == request.headers.get("host")
            site = request.headers.get("sec-fetch-site", "same-origin")
            if request.headers.get("x-trailnet") != "1" or not same or site != "same-origin":
                await problem("cross_site", 403)(scope, receive, send)
                return
            try:
                size = int(request.headers.get("content-length", "0"))
            except ValueError:
                size = MAX_BODY + 1
            if size > MAX_BODY or "transfer-encoding" in request.headers:
                await problem("too_large", 413)(scope, receive, send)
                return

        async def secured(message: Message) -> None:
            if message["type"] == "http.response.start":
                message["headers"] = [
                    *message.get("headers", []),
                    (b"x-content-type-options", b"nosniff"),
                    (b"referrer-policy", b"no-referrer"),
                    (b"x-frame-options", b"DENY"),
                    (
                        b"content-security-policy",
                        b"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; "
                        b"frame-src https://www.youtube-nocookie.com; "
                        b"object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
                    ),
                ]
            await send(message)

        await self.app(scope, receive, secured)


def problem(code: str, status: int, **extra: Any) -> JSONResponse:
    headers = {"Cache-Control": "no-store"}
    if extra.get("retryAfter"):
        headers["Retry-After"] = str(extra["retryAfter"])
    return JSONResponse({"error": code, **extra}, status, headers)


def fresh(value: Any, status: int = 200) -> JSONResponse:
    return JSONResponse(value, status, {"Cache-Control": "no-store"})


async def body(request: Request) -> dict[str, Any]:
    try:
        value = await request.json()
    except ValueError:
        raise HTTPException(400, "invalid_json") from None
    if not isinstance(value, dict):
        raise HTTPException(400, "invalid_json")
    return value


@lru_cache(maxsize=128)
def squeezed(path: Path, _changed: int) -> bytes:
    return gzip.compress(path.read_bytes(), mtime=0)


async def app_file(request: Request, path: Path, headers: dict[str, str]) -> Response:
    """A file of the app itself, compressed when that helps. There are few of them, so the results stay in memory."""
    if path.suffix not in {".html", ".js", ".css", ".svg", ".webmanifest"}:
        return FileResponse(path, headers=headers)
    headers = {**headers, "Vary": "Accept-Encoding"}
    if "gzip" not in request.headers.get("accept-encoding", ""):
        return FileResponse(path, headers=headers)
    small = await asyncio.to_thread(squeezed, path, path.stat().st_mtime_ns)
    return Response(small, headers={**headers, "Content-Encoding": "gzip"}, media_type=mimetypes.guess_type(path)[0])


class Accounts:
    """Account lookups with a cache that honours the upstream TTL, one request at a time per game. Steam counts as one more
    game, because its limits cover all of them together."""

    def __init__(self, games: dict[str, Game], user_agent: str, key: Callable[[str], str | None] = lambda _: None):
        self.games, self.key = games, key
        self.client = httpx.AsyncClient(headers={"User-Agent": user_agent}, timeout=20)
        self.cache: dict[tuple[str, str], tuple[float, float, dict[str, Any]]] = {}
        self.failures: dict[tuple[str, str], tuple[float, AccountError]] = {}
        self.blocked: dict[str, float] = {}
        self.locks = {g: asyncio.Lock() for g in [*games, *(g + LIVE for g in games), STEAM]}

    async def get(self, game: str, account: str) -> dict[str, Any]:
        module = self.games[game].server
        if module.account is None or not re.fullmatch(module.account_id, account):
            raise AccountError("invalid_id", 400)
        return await self._lookup(game, account, await self._keyed(game, module.account), account)

    async def _keyed(self, game: str, ask: Callable[..., Awaitable[AccountResult]]) -> Callable[..., Awaitable[AccountResult]]:
        """The same question with the server's key, for a service that wants one."""
        if not self.games[game].server.account_key:
            return ask
        key = await asyncio.to_thread(self.key, game)
        if key is None:
            raise AccountError("no_key", 409)
        return partial(ask, key=key)

    def forget(self, game: str) -> None:
        """A new key deserves a new try."""
        for asked in (game, game + LIVE):
            self.blocked.pop(asked, None)
        self.failures = {k: v for k, v in self.failures.items() if k[0] not in {game, game + LIVE}}

    async def steam(self, game: str, who: str) -> dict[str, Any]:
        apps = self.games[game].steam
        if not apps or not re.fullmatch(steam.ID, who):
            raise AccountError("invalid_id", 400)
        return await self._lookup(STEAM, f"{apps[0]}/{who.lower()}", partial(steam.lookup, apps=apps), who)

    async def live(self, game: str) -> dict[str, Any]:
        """The same answer for everybody. It has its own lock and back-off, so a limit on accounts doesn't stop it."""
        ask = self.games[game].server.live
        if ask is None:
            raise AccountError("not_found", 404)
        keyed = await self._keyed(game, ask)
        return await self._lookup(game + LIVE, "", lambda client, _: keyed(client), "")

    async def _lookup(self, game: str, name: str, ask: Lookup, account: str) -> dict[str, Any]:
        key = (game, name)
        async with self.locks[game]:
            now = time.time()
            hit = self.cache.get(key)
            if hit and hit[0] > now:
                return self._reply(hit, False)
            failed = self.failures.get(key)
            wait = max(self.blocked.get(game, 0), failed[0] if failed else 0) - now
            if wait > 0:
                if hit:
                    return self._reply(hit, True)
                code, status = (failed[1].code, failed[1].status) if failed else ("rate_limited", 429)
                raise AccountError(code, status, int(wait) + 1)
            try:
                result = await ask(self.client, account)
            except AccountError as error:
                pause = error.retry_after or 60
                self.failures[key] = (now + pause, error)
                if error.code == "rate_limited":
                    self.blocked[game] = now + pause
                if hit and error.status >= 429:
                    return self._reply(hit, True)
                raise
            self.failures.pop(key, None)
            entry = (now + max(60, result.ttl), now, result.data)
            self.cache[key] = entry
            while len(self.cache) > MAX_CACHED_ACCOUNTS:
                self.cache.pop(next(iter(self.cache)))
            while len(self.failures) > MAX_CACHED_ACCOUNTS:
                self.failures.pop(next(iter(self.failures)))
            return self._reply(entry, False)

    @staticmethod
    def _reply(entry: tuple[float, float, dict[str, Any]], stale: bool) -> dict[str, Any]:
        def iso(t: float) -> str:
            return datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%M:%SZ")

        return {**entry[2], "fetchedAt": iso(entry[1]), "refreshAfter": iso(entry[0]), "stale": stale}


def age_hours(stamp: str | None) -> float:
    if not stamp:
        return float("inf")
    return (datetime.now(UTC) - datetime.fromisoformat(stamp)).total_seconds() / 3600


def create_app(config: Config | None = None) -> Starlette:
    config = config or Config.load()
    store = Store(config.db)
    signin = SignIn(store)
    games = {g.id: g for g in load_games(config.games)}
    accounts = Accounts(games, config.user_agent, store.service_key)
    published = published_root(config.data)
    sender = Sender(store.push_key(new_key), accounts.client)
    reminders = Reminders(config, store, games, sender)

    def data_index() -> dict[str, Any]:
        index: dict[str, Any] = read_json(published / "index.json", {"games": {}, "generatedAt": None})
        for game in index["games"].values():
            for source in game["sources"]:
                source["stale"] = not source.get("ok") or age_hours(source.get("syncedAt")) > config.stale_after_hours
        return index

    def updater() -> dict[str, Any]:
        state: dict[str, Any] = read_json(config.status / "updater.json", {})
        return state

    def health_state() -> tuple[dict[str, Any], int]:
        problems = []
        code = 200
        try:
            store.check()
        except Exception as error:
            code = 503
            problems.append(f"database: {type(error).__name__}")
        index = data_index()
        synced: dict[str, dict[str, Any]] = {}
        for name in games:
            entry = index["games"].get(name)
            if entry is None or not entry.get("version"):
                problems.append(f"{name}: no published data")
                synced[name] = {"lastSync": None, "ok": False}
                continue
            times = [s.get("syncedAt") for s in entry["sources"]]
            stale = [s["name"] for s in entry["sources"] if s["stale"]]
            synced[name] = {
                "lastSync": min((t for t in times if t), default=None), "ok": not stale and not entry.get("error"),
                "stale": stale,
            }
            if entry.get("error"):
                problems.append(f"{name}: publishing failed")
            if stale:
                problems.append(f"{name}: stale sources {', '.join(stale)}")
        state = updater()
        if state.get("lastError"):
            problems.append(f"updates: {state['lastError']}")
        status = "error" if code != 200 else "degraded" if problems else "ok"
        return {
            "status": status, "version": config.version, "games": synced,
            "lastUpdateCheck": state.get("lastCheck"), "problems": problems,
        }, code

    async def health(_: Request) -> Response:
        value, code = await asyncio.to_thread(health_state)
        return fresh(value, code)

    def writable() -> None:
        # Set by the host while an update is in progress. Devices keep their edits queued and retry.
        if (config.status / "maintenance").exists():
            raise HTTPException(503, "maintenance")

    async def profiles(request: Request) -> Response:
        """With accounts, there is one profile here: your own."""
        visitor: Visitor = request.state.visitor
        if request.method == "GET":
            found = await asyncio.to_thread(store.profiles)
            admin = visitor.me is not None and visitor.me.admin
            return fresh({"profiles": [p for p in found if visitor.owns(p["id"])], "accounts": visitor.accounts, "admin": admin})
        value = await body(request)
        name, profile = value.get("name"), value.get("id")
        if not isinstance(name, str) or not 0 < len(name.strip()) <= MAX_NAME:
            return problem("invalid_name", 400)
        if not isinstance(profile, str) or not ID.fullmatch(profile):
            return problem("invalid_id", 400)
        if not visitor.owns(profile):
            return problem("forbidden", 403)
        writable()
        if visitor.accounts:
            await asyncio.to_thread(signin.rename, profile, name)
        else:
            await asyncio.to_thread(store.save_profile, profile, name.strip())
        return fresh({"id": profile})

    async def delete_profile(request: Request) -> Response:
        visitor: Visitor = request.state.visitor
        if not visitor.owns(request.path_params["id"]):
            return problem("forbidden", 403)
        writable()
        await asyncio.to_thread(signin.remove if visitor.accounts else store.delete_profile, request.path_params["id"])
        return fresh({})

    def signed_in(request: Request, token: str) -> Response:
        reply = fresh({})
        # Tailscale Serve ends the TLS and says so in a header. Over plain http, a Secure cookie would never come back.
        secure = "https" in (request.url.scheme, request.headers.get("x-forwarded-proto"))
        reply.set_cookie(COOKIE, token, max_age=400 * 86400, secure=secure, httponly=True, samesite="strict")
        return reply

    async def session(request: Request) -> Response:
        if request.method == "DELETE":
            await asyncio.to_thread(signin.sign_out, request.cookies.get(COOKIE))
            reply = fresh({})
            reply.delete_cookie(COOKIE, httponly=True, samesite="strict")
            return reply
        value = await body(request)
        writable()
        return signed_in(request, await asyncio.to_thread(signin.sign_in, value.get("name"), value.get("pin")))

    async def start_accounts(request: Request) -> Response:
        value = await body(request)
        writable()
        return signed_in(request, await asyncio.to_thread(signin.start, str(value.get("id")), value.get("pin")))

    def myself(request: Request) -> Account:
        me: Account | None = request.state.visitor.me
        if me is None:
            raise SignInError("accounts_off", 409)
        return me

    async def own_pin(request: Request) -> Response:
        me, value = myself(request), await body(request)
        writable()
        return signed_in(request, await asyncio.to_thread(signin.change_pin, me, value.get("current"), value.get("pin")))

    async def all_accounts(request: Request) -> Response:
        myself(request)
        if request.method == "GET":
            return fresh({"accounts": await asyncio.to_thread(signin.accounts)})
        value = await body(request)
        writable()
        return fresh({"id": await asyncio.to_thread(signin.create, value.get("name"), value.get("pin"))})

    async def one_account(request: Request) -> Response:
        me, profile = myself(request), request.path_params["id"]
        value = {} if request.method == "DELETE" else await body(request)
        writable()
        if request.method == "DELETE":
            await asyncio.to_thread(signin.remove, profile)
        elif "pin" in value:
            if profile == me.id:  # That one asks for the current PIN.
                return problem("forbidden", 403)
            await asyncio.to_thread(signin.set_pin, profile, value["pin"])
        elif "name" in value:
            await asyncio.to_thread(signin.rename, profile, value["name"])
        else:
            await asyncio.to_thread(signin.set_admin, profile, value.get("admin"))
        return fresh({})

    async def exchange(request: Request) -> Response:
        if not request.state.visitor.owns(request.path_params["id"]):
            return problem("forbidden", 403)
        value = await body(request)
        facts, since, sent = value.get("facts"), value.get("since"), value.get("now")
        if not isinstance(facts, list) or len(facts) > 20_000 or not isinstance(since, int) or not isinstance(sent, int):
            return problem("invalid_request", 400)
        for f in facts:
            valid = (
                isinstance(f, dict)
                and isinstance(f.get("key"), str) and re.fullmatch(r"[A-Za-z0-9_./:-]{1,120}", f["key"])
                and isinstance(f.get("game"), str) and re.fullmatch(r"[a-z][a-z0-9-]{1,30}", f["game"])
                and isinstance(f.get("device"), str) and ID.fullmatch(f["device"])
                and type(f.get("editedAt")) is int and abs(f["editedAt"]) < 2**53
                and isinstance(f.get("value"), str | int | float | bool | None)
                and (not isinstance(f["value"], str) or len(f["value"]) <= 2000)
            )
            if not valid:
                return problem("invalid_fact", 400)
        writable()
        offset = int(time.time() * 1000) - sent
        result = await asyncio.to_thread(store.exchange, request.path_params["id"], since, facts, offset)
        return problem("no_profile", 404) if result is None else fresh(result)

    async def account(request: Request) -> Response:
        game = request.path_params["game"]
        if game not in games:
            return problem("not_found", 404)
        lookup = accounts.steam if "/steam/" in request.url.path else accounts.get
        try:
            return fresh(await lookup(game, request.path_params["account"]))
        except AccountError as error:
            return problem(error.code, error.status, retryAfter=error.retry_after)

    async def live(request: Request) -> Response:
        game = request.path_params["game"]
        if game not in games:
            return problem("not_found", 404)
        try:
            return fresh(await accounts.live(game))
        except AccountError as error:
            return problem(error.code, error.status, retryAfter=error.retry_after)

    async def service_key(request: Request) -> Response:
        """Takes the key and never shows it again."""
        game, key = request.path_params["game"], (await body(request)).get("key")
        if game not in games or not games[game].server.account_key:
            return problem("not_found", 404)
        if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{8,200}", key):
            return problem("invalid_key", 400)
        writable()
        await asyncio.to_thread(store.save_service_key, game, key)
        accounts.forget(game)
        return fresh({})

    async def push_key(_: Request) -> Response:
        return fresh({"key": sender.public})

    def target_in(value: dict[str, Any]) -> Target:
        fields = [value.get(k) for k in ("endpoint", "p256dh", "auth")]
        if not all(isinstance(f, str) for f in fields) or not valid_target(target := Target(*map(str, fields))):
            raise HTTPException(400, "invalid_device")
        return target

    async def push_device(request: Request) -> Response:
        value = await body(request)
        if request.path_params["action"] == "remove":
            writable()
            await asyncio.to_thread(store.remove_device, str(value.get("endpoint")))
            return fresh({})
        target = target_in(value)
        if request.path_params["action"] == "test":
            try:
                await sender.send(target, {"title": "Reminders work", "body": "This is what they look like on this device.", "url": "/settings/reminders"}, 300)
            except PushError as error:
                return problem("push_gone" if isinstance(error, Gone) else "push_failed", 502)
            return fresh({})
        if request.path_params["action"] != "save":
            return problem("not_found", 404)
        zone, profile = value.get("timezone"), value.get("profile")
        try:
            ZoneInfo(str(zone))
        except (ValueError, OSError, KeyError):
            return problem("invalid_timezone", 400)
        if not request.state.visitor.owns(str(profile)):
            return problem("forbidden", 403)
        writable()
        saved = await asyncio.to_thread(store.save_device, target.endpoint, str(profile), target.p256dh, target.auth, str(zone), int(time.time()))
        return fresh({}) if saved else problem("no_profile", 404)

    async def updates(_: Request) -> Response:
        auto = await asyncio.to_thread(lambda: read_text(config.control / "auto-update") != "off")
        pending = [n for n in ("check", "update") if (config.control / f"request-{n}").exists()]
        return fresh({"installed": config.version, "auto": auto, "pending": pending, **updater()})

    async def request_update(request: Request) -> Response:
        # The path picks one of two fixed names. Nothing from the browser reaches the host.
        action = {"check": "request-check", "update": "request-update"}.get(request.path_params["action"])
        if action is None:
            return problem("not_found", 404)
        await asyncio.to_thread(write_bytes, config.control / action, b"")
        return fresh({}, 202)

    async def set_auto(request: Request) -> Response:
        enabled = (await body(request)).get("enabled")
        if not isinstance(enabled, bool):
            return problem("invalid_request", 400)
        await asyncio.to_thread(write_bytes, config.control / "auto-update", b"on" if enabled else b"off")
        return fresh({"auto": enabled})

    async def changelog(_: Request) -> Response:
        return fresh({"text": await asyncio.to_thread(read_text, config.changelog)})

    async def index(_: Request) -> Response:
        return fresh({**await asyncio.to_thread(data_index), "appVersion": config.version})

    async def data_file(request: Request) -> Response:
        p = request.path_params
        path = published / p["game"] / p["version"] / f"{p['name']}.json"
        if not all(re.fullmatch(r"[a-z0-9-]+", p[k]) for k in ("game", "version", "name")) or not path.is_file():
            return problem("not_found", 404)
        headers = {"Cache-Control": IMMUTABLE, "Vary": "Accept-Encoding"}
        packed = path.with_name(f"{path.name}.gz")
        if "gzip" in request.headers.get("accept-encoding", "") and packed.is_file():
            path, headers = packed, {**headers, "Content-Encoding": "gzip"}
        return FileResponse(path, headers=headers, media_type="application/json")

    async def asset(request: Request) -> Response:
        root = (config.data / "assets").resolve()
        path = (root / request.path_params["path"]).resolve()
        if root not in path.parents or not path.is_file():
            return problem("not_found", 404)
        return FileResponse(path, headers={"Cache-Control": "public, max-age=604800"})

    async def static(request: Request) -> Response:
        root = config.static.resolve()
        path = (root / request.path_params["path"]).resolve()
        if root in path.parents and path.is_file():
            hashed = path.parent == root / "assets"
            headers = {"Cache-Control": IMMUTABLE if hashed else "no-cache"}
            return await app_file(request, path, headers)
        if request.url.path.startswith(("/api/", "/assets/", "/data/")) or not (root / "index.html").is_file():
            return problem("not_found", 404)
        return await app_file(request, root / "index.html", {"Cache-Control": "no-cache"})

    async def on_http_error(_: Request, error: Exception) -> Response:
        assert isinstance(error, HTTPException)
        extra = {"retryAfter": 5} if error.status_code == 503 else {}
        code = error.detail if re.fullmatch(r"[a-z_]+", error.detail) else "http_error"
        return problem(code, error.status_code, **extra)

    async def on_sign_in_error(_: Request, error: Exception) -> Response:
        assert isinstance(error, SignInError)
        return problem(error.code, error.status, **({"retryAfter": error.retry_after} if error.retry_after else {}))

    def gate(handler: Handler, access: str) -> Handler:
        async def checked(request: Request) -> Response:
            visitor = await asyncio.to_thread(signin.visitor, request.cookies.get(COOKIE))
            if visitor.accounts and visitor.me is None:
                return problem("signed_out", 401)
            if access == ADMIN and visitor.me is not None and not visitor.me.admin:
                return problem("forbidden", 403)
            request.state.visitor = visitor
            return await handler(request)

        return handler if access == ANYONE else checked

    @asynccontextmanager
    async def lifespan(_: Starlette) -> AsyncIterator[None]:
        loop = asyncio.create_task(reminders.run())
        yield
        loop.cancel()
        await accounts.client.aclose()

    # Who may ask, once the server has accounts. Before that, everyone may.
    routes: list[tuple[str, Handler, list[str], str]] = [
        ("/health", health, ["GET"], ANYONE),
        ("/api/profiles", profiles, ["GET", "POST"], MEMBER),
        ("/api/profiles/{id}", delete_profile, ["DELETE"], MEMBER),
        ("/api/profiles/{id}/exchange", exchange, ["POST"], MEMBER),
        ("/api/session", session, ["POST", "DELETE"], ANYONE),
        ("/api/session/pin", own_pin, ["POST"], MEMBER),
        ("/api/accounts", all_accounts, ["GET", "POST"], ADMIN),
        ("/api/accounts/start", start_accounts, ["POST"], ANYONE),
        ("/api/accounts/{id}", one_account, ["POST", "DELETE"], ADMIN),
        ("/api/games/{game}/account/{account}", account, ["GET"], MEMBER),
        ("/api/games/{game}/steam/{account}", account, ["GET"], MEMBER),
        ("/api/games/{game}/live", live, ["GET"], MEMBER),
        ("/api/games/{game}/key", service_key, ["POST"], ADMIN),
        ("/api/push", push_key, ["GET"], MEMBER),
        ("/api/push/{action}", push_device, ["POST"], MEMBER),
        ("/api/updates", updates, ["GET"], MEMBER),
        ("/api/updates/auto", set_auto, ["POST"], ADMIN),
        ("/api/updates/{action}", request_update, ["POST"], ADMIN),
        ("/api/changelog", changelog, ["GET"], MEMBER),
        ("/data/index.json", index, ["GET"], ANYONE),
        ("/data/{game}/{version}/{name}.json", data_file, ["GET"], ANYONE),
        ("/data/assets/{path:path}", asset, ["GET"], ANYONE),
        ("/{path:path}", static, ["GET"], ANYONE),
    ]
    return Starlette(
        routes=[Route(path, gate(handler, access), methods=methods) for path, handler, methods, access in routes],
        middleware=[Middleware(Guard)],
        exception_handlers={HTTPException: on_http_error, SignInError: on_sign_in_error},
        lifespan=lifespan,
    )


def read_text(path: Path) -> str:
    try:
        return path.read_text("utf-8")
    except FileNotFoundError:
        return ""
