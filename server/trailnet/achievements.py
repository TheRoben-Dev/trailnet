"""The file `achievements`, which any game may publish. The core shows it, keeps the ticks and hides what's a spoiler."""

from __future__ import annotations

from typing import Any


def leaves(req: Any) -> list[str]:
    if isinstance(req, str):
        return [req]
    if isinstance(req, dict) and len(req) == 1 and next(iter(req)) in {"all", "any"} and isinstance(next(iter(req.values())), list):
        return [x for r in next(iter(req.values())) for x in leaves(r)] or ["(empty rule)"]
    return [f"(malformed: {req!r})"]


def problems(data: dict[str, Any], points: set[str]) -> list[str]:
    """What would go wrong on the page. An unknown rule keeps its achievement hidden."""
    out = []
    groups, seen = {g["id"] for g in data["groups"]}, set()
    for item in data["items"]:
        if item["id"] in seen:
            out.append(f"{item['id']} is there twice")
        seen.add(item["id"])
        if item["group"] not in groups:
            out.append(f"{item['id']} belongs to {item['group']}, which is not a group")
        for leaf in leaves(item["req"]) if "req" in item else ():
            if leaf not in points:
                out.append(f"{item['id']} points to {leaf}, which is not a part of the story")
    return out
