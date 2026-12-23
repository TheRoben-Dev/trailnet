"""Red Dead Redemption 2: marker data, Steam achievements and the published dataset."""

from trailnet.games import ServerModule, Source

from . import steam, wild
from .dataset import build
from .upstream import SITE

LICENSE = "public domain (Unlicense)"

module = ServerModule(
    sources=[
        Source("markers", "RDOMap: story mode collectibles", SITE, LICENSE, wild.fetch_markers, wild.validate_markers),
        Source("wildlife", "RDOMap: animals, fish and plants", SITE, LICENSE, wild.fetch_wildlife, wild.validate_wildlife),
    ],
    build=build,
    account=steam.lookup,
    account_id=steam.ID,
)
