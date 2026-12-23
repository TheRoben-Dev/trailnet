"""Warframe: what gives mastery and where it drops, what's running right now, and public player profiles."""

from trailnet.games import ServerModule, Source

from . import account, live, upstream
from .dataset import assets, build

NPM = "https://www.npmjs.com/package"
GITHUB = "https://github.com/WFCD"
MIT = "MIT, content by Digital Extremes"

module = ServerModule(
    sources=[
        Source("items", "WFCD: Warframe items", f"{NPM}/{upstream.ITEMS}", MIT, upstream.fetch_items, upstream.validate_items),
        Source("drops", "WFCD: the official drop tables", f"{GITHUB}/warframe-drop-data", MIT, upstream.fetch_drops, upstream.validate_drops),
        Source("nodes", "WFCD: names of places", f"{GITHUB}/warframe-worldstate-data", MIT, upstream.fetch_nodes, upstream.validate_nodes),
        Source("codex", "Warframe Public Export Plus: codex", f"{NPM}/{upstream.CODEX}", MIT, upstream.fetch_codex, upstream.validate_codex),
    ],
    build=build,
    account=account.lookup,
    account_id=account.ID,
    live=live.lookup,
    assets=assets,
)
