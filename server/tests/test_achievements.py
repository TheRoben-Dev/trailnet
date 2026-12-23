from __future__ import annotations

from typing import Any

from trailnet.achievements import problems


def test_problems_name_the_achievement_and_nothing_else() -> None:
    items: list[dict[str, Any]] = [
        {"id": "a", "group": "g", "name": "Fine"}, {"id": "b", "group": "g", "name": "Fine", "req": {"any": ["p1", {"all": ["p2"]}]}},
        {"id": "c", "group": "x", "name": "SECRET"}, {"id": "a", "group": "g", "name": "SECRET"},
        {"id": "d", "group": "g", "name": "SECRET", "req": {"all": ["p1", "p9"]}}, {"id": "e", "group": "g", "name": "SECRET", "req": {"all": []}},
    ]
    found = problems({"groups": [{"id": "g", "name": "G"}], "items": items}, {"p1", "p2"})
    assert [f.split(" ")[0] for f in found] == ["c", "a", "d", "e"] and "SECRET" not in str(found)
