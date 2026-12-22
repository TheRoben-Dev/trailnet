"""Copies the synced mission list into content/quests.yaml, for CI and for a server that hasn't synced yet.

    python games/hsr/snapshot.py .state/data/sources/hsr/quests.json
"""

import json
import sys
from pathlib import Path

HEAD = """# Snapshot of the synced mission list (docs/DATA_SOURCES.md), used by CI and before the first sync.
# Refresh: python games/hsr/snapshot.py .state/data/sources/hsr/quests.json
"""


def lines(items: list[dict[str, object]]) -> str:
    return ",\n".join(json.dumps(i, ensure_ascii=False) for i in items)


data = json.loads(Path(sys.argv[1]).read_text("utf-8"))
target = Path(__file__).parent / "content/quests.yaml"
target.write_text(
    f'{HEAD}{{\n"gameVersion": {json.dumps(data["gameVersion"])},\n"kinds": {json.dumps(data["kinds"])},\n'
    f'"chapters": [\n{lines(data["chapters"])}\n],\n"points": [\n{lines(data["points"])}\n]\n}}\n', "utf-8")
