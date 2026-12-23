"""Grand Theft Auto VI: marker data, the ground of the map and the published dataset."""

from trailnet.games import ServerModule, Source

from . import leonida
from .dataset import build

LICENSE = "CC BY 4.0, changed by TrailNet"

# The game's official picture in the PlayStation Store. The game isn't on Steam, where the other games' pictures come from.
COVER = "https://image.api.playstation.com/vulcan/ap/rnd/202606/1819/f73cd287d6bbf6a95aa5a93f5a294a2614288a00af4dcdba.png?w=1440"

module = ServerModule(
    sources=[
        Source("markers", "Open GTA 6 Map: places and collectibles", leonida.SITE, LICENSE, leonida.fetch_markers, leonida.validate_markers),
        Source("ground", "Open GTA 6 Map: land, roads and rails", leonida.SITE, LICENSE, leonida.fetch_ground, leonida.validate_ground),
    ],
    build=build,
    assets=lambda _: {"cover.jpg": COVER},
)
