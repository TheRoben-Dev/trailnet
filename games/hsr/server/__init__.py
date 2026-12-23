"""Honkai: Star Rail: sources, account lookups and the published dataset."""

from trailnet.games import ServerModule, Source

from . import account, achievements, activities, builds, lore, news, quests, resources, upgrades, warps
from .dataset import build
from .reminders import reminders

module = ServerModule(
    sources=[
        Source("resources", "StarRailRes", "https://github.com/Mar-7th/StarRailRes",
               "AGPL-3.0; game content © COGNOSPHERE", resources.fetch, resources.validate),
        Source("builds", "Fribbels HSR Optimizer", "https://github.com/fribbels/hsr-optimizer",
               "MIT, © 2024 Fribbels", builds.fetch, builds.validate),
        Source("quests", "turnbasedgamedata: missions", "https://gitlab.com/Dimbreath/turnbasedgamedata",
               "no license stated; names and order only, content © COGNOSPHERE", quests.fetch, quests.validate),
        Source("news", "HoYoverse in-game notices", "https://hsr.hoyoverse.com/en-us/news",
               "no terms stated for this address; text © COGNOSPHERE", warps.fetch, news.validate),
        Source("activities", "turnbasedgamedata: enemies and endgame", "https://gitlab.com/Dimbreath/turnbasedgamedata",
               "no license stated; enemy weaknesses and dates only, content © COGNOSPHERE", activities.fetch, activities.validate),
        Source("upgrades", "turnbasedgamedata: levels and Trailblaze Power", "https://gitlab.com/Dimbreath/turnbasedgamedata",
               "no license stated; numbers only, content © COGNOSPHERE", upgrades.fetch, upgrades.validate),
        Source("lore", "turnbasedgamedata: books and archive", "https://gitlab.com/Dimbreath/turnbasedgamedata",
               "no license stated; the game's own texts © COGNOSPHERE, fetched for this server only", lore.fetch, lore.validate),
        Source("achievements", "StarRailRes: achievements", "https://github.com/Mar-7th/StarRailRes",
               "AGPL-3.0; game content © COGNOSPHERE", achievements.fetch, achievements.validate),
    ],
    build=build,
    account=account.lookup,
    account_id=r"[1-9][0-9]{8,9}",
    assets=resources.assets,
    reminders=reminders,
)
