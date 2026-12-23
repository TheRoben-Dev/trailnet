"""Zenless Zone Zero: sources, account lookups and the published dataset."""

from trailnet.games import ServerModule, Source

from . import account, achievements, builds, quests, resources, tables, upgrades, warps
from .dataset import build
from .reminders import reminders

module = ServerModule(
    sources=[
        Source("resources", "EnkaNetwork's ZZZ store", "https://github.com/EnkaNetwork/API-docs/tree/master/store/zzz",
               "no license stated; game content © COGNOSPHERE", resources.fetch, resources.validate),
        Source("builds", "ZenlessData: the game's own recommendations", tables.SITE,
               "no license stated, asks for credit; content © COGNOSPHERE", builds.fetch, builds.validate),
        Source("upgrades", "ZenlessData: costs and stages", tables.SITE,
               "no license stated, asks for credit; content © COGNOSPHERE", upgrades.fetch, upgrades.validate),
        Source("quests", "ZenlessData: story", tables.SITE,
               "no license stated, asks for credit; names and order only, content © COGNOSPHERE", quests.fetch, quests.validate),
        Source("news", "HoYoverse in-game notices", "https://zenless.hoyoverse.com/en-us/news",
               "no terms stated for this address; text © COGNOSPHERE", warps.fetch, warps.validate),
        Source("achievements", "ZenlessData: achievements", tables.SITE,
               "no license stated, asks for credit; content © COGNOSPHERE", achievements.fetch, achievements.validate),
    ],
    build=build,
    account=account.lookup,
    account_id=r"[1-9][0-9]{7,9}",
    assets=resources.assets,
    reminders=reminders,
)
