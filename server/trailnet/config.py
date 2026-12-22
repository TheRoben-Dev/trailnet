"""Paths and settings, all from the environment so containers and tests share one code path."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]


def _path(name: str, default: Path) -> Path:
    return Path(os.environ.get(name, str(default)))


@dataclass(frozen=True)
class Config:
    version: str
    db: Path
    data: Path
    control: Path
    status: Path
    overrides: Path
    games: Path
    static: Path
    changelog: Path
    user_agent: str
    stale_after_hours: float

    @staticmethod
    def load() -> Config:
        state = _path("TRAILNET_STATE", REPO / ".state")
        version = os.environ.get("TRAILNET_VERSION", "0.0.0-dev")
        return Config(
            version=version,
            db=_path("TRAILNET_DB", state / "db" / "trailnet.sqlite3"),
            data=_path("TRAILNET_DATA", state / "data"),
            control=_path("TRAILNET_CONTROL", state / "control"),
            status=_path("TRAILNET_STATUS", state / "status"),
            overrides=_path("TRAILNET_OVERRIDES", state / "overrides"),
            games=_path("TRAILNET_GAMES", REPO / "games"),
            static=_path("TRAILNET_STATIC", REPO / "web" / "dist"),
            changelog=_path("TRAILNET_CHANGELOG", REPO / "CHANGELOG.md"),
            user_agent=os.environ.get("TRAILNET_USER_AGENT", f"TrailNet/{version} (self-hosted)"),
            stale_after_hours=float(os.environ.get("TRAILNET_STALE_AFTER_HOURS", "72")),
        )
