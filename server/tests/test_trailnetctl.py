"""How the host tool finds a release. testing/lumen/run.py covers the updates themselves."""

from __future__ import annotations

import importlib.util
import json
import time
import urllib.error
from email.message import Message
from importlib.machinery import SourceFileLoader
from pathlib import Path
from typing import Any

import pytest

TOOL = Path(__file__).parents[2] / "deploy/trailnetctl"
WEB = "https://github.com/TheRoben-Dev/trailnet/releases"


@pytest.fixture
def ctl(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Any:
    monkeypatch.setenv("TRAILNET_ROOT", str(tmp_path))
    monkeypatch.setattr("sys.dont_write_bytecode", True)
    loader = SourceFileLoader("trailnetctl", str(TOOL))
    spec = importlib.util.spec_from_loader("trailnetctl", loader)
    assert spec
    module = importlib.util.module_from_spec(spec)
    loader.exec_module(module)
    return module


def refusal(code: int, **headers: str) -> urllib.error.HTTPError:
    message = Message()
    for name, value in headers.items():
        message[name.replace("_", "-")] = value
    return urllib.error.HTTPError("https://api.github.com/x", code, "no", message, None)


def public(ctl: Any) -> dict[str, Any]:
    value: dict[str, Any] = json.loads((ctl.STATUS / "updater.json").read_text())
    return value


def test_a_public_release_is_found_without_the_api(ctl: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    asked = []

    def request(url: str, accept: str) -> bytes:
        asked.append(url)
        return json.dumps({"version": "1.2.3", "notes": "- New"}).encode()

    monkeypatch.setattr(ctl, "request", request)
    release = ctl.latest_release()
    assert asked == [f"{WEB}/latest/download/release.json"]
    assert (release["version"], release["changelog"]) == ("1.2.3", "- New")
    assert release["assets"]["trailnet-host.tar.gz"] == f"{WEB}/download/v1.2.3/trailnet-host.tar.gz"


def test_a_token_uses_the_api(ctl: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    ctl.write(ctl.ETC / "github-token", "secret\n")
    asked = []

    def request(url: str, accept: str) -> bytes:
        asked.append(url)
        return json.dumps({"tag_name": "v1.2.3", "body": "- New", "assets": [{"name": "release.json", "url": "u"}]}).encode()

    monkeypatch.setattr(ctl, "request", request)
    assert ctl.latest_release() == {"version": "1.2.3", "changelog": "- New", "assets": {"release.json": "u"}}
    assert asked == ["https://api.github.com/repos/TheRoben-Dev/trailnet/releases/latest"]


def test_a_limit_is_told_from_other_refusals(ctl: Any) -> None:
    now = time.time()
    used_up = ctl.refused(refusal(403, x_ratelimit_remaining="0", x_ratelimit_reset=str(int(now + 1800))), "u")
    assert "too many requests" in str(used_up) and abs(used_up.retry_at - now - 1800) < 2
    assert abs(ctl.refused(refusal(429, retry_after="120"), "u").retry_at - now - 120) < 2
    assert ctl.refused(refusal(429), "u").retry_at > now
    other = ctl.refused(refusal(403, x_ratelimit_remaining="12"), "u?q")
    assert (str(other), other.retry_at) == ("GitHub answered 403 for u", None)


def test_ticks_wait_for_the_limit_and_then_check(ctl: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    checks = []

    def latest() -> dict[str, Any]:
        checks.append(1)
        raise ctl.Failure("too many", time.time() + 1800)

    monkeypatch.setattr(ctl, "latest_release", latest)
    monkeypatch.setattr(ctl, "sync", lambda: True)
    monkeypatch.setattr(ctl, "backup", lambda target: target.mkdir(parents=True))
    ctl.RELEASES.mkdir(parents=True)
    ctl.BACKUPS.mkdir(parents=True)
    ctl.update_state(latest="9.9.9")  # A release that's waiting is otherwise looked up at every tick.
    ctl.tick()
    assert public(ctl)["lastError"] == "update check failed: too many" and public(ctl)["retryAt"].endswith("Z")
    ctl.tick()
    assert len(checks) == 1
    ctl.update_state(retryAt=time.time() - 1)
    ctl.tick()
    assert len(checks) == 2
    ctl.CONTROL.mkdir(parents=True)
    (ctl.CONTROL / "request-check").touch()
    ctl.tick()
    assert len(checks) == 3
