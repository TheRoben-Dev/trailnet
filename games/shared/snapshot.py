"""Copies a game's synced story into its content/quests.yaml, for CI and for a server that hasn't synced yet.

    python games/shared/snapshot.py hsr .state/data/sources/hsr/quests.json
"""

import json
import sys
from pathlib import Path

HEAD = """# Snapshot of the synced mission list (docs/DATA_SOURCES.md), used by CI and before the first sync.
# Refresh: python games/shared/snapshot.py {0} .state/data/sources/{0}/quests.json
"""


def lines(items: list[dict[str, object]]) -> str:
    return ",\n".join(json.dumps(i, ensure_ascii=False) for i in items)


game = sys.argv[1]
data = json.loads(Path(sys.argv[2]).read_text("utf-8"))
target = Path(__file__).parents[1] / game / "content/quests.yaml"
target.write_text(
    f'{HEAD.format(game)}{{\n"gameVersion": {json.dumps(data["gameVersion"])},\n"kinds": {json.dumps(data["kinds"])},\n'
    f'"chapters": [\n{lines(data["chapters"])}\n],\n"points": [\n{lines(data["points"])}\n]\n}}\n', "utf-8")
