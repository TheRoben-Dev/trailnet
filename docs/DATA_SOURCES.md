# Data sources

Star Rail's come first, then [Zenless Zone Zero's](#zenless-zone-zero), [Red Dead Redemption 2's](#red-dead-redemption-2), [Fortnite's](#fortnite),
[Warframe's](#warframe), [No Man's Sky's](#no-mans-sky), [Grand Theft Auto VI's](#grand-theft-auto-vi),
[Grand Theft Auto V's](#grand-theft-auto-v), [ARK: Survival Ascended's](#ark-survival-ascended), [Destiny 2's](#destiny-2),
[Stardew Valley's](#stardew-valley) and [The Elder Scrolls V: Skyrim's](#the-elder-scrolls-v-skyrim).

Checked on 2026-12-22 by fetching each source and reading real responses. Game version on that day: 4.7, with 4.8
announced for 2026-12-23.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Characters, relics, light cones, stats, images | Mar-7th/StarRailRes | `resources` | Works, lags releases by days |
| Build weights, sets, main stats, teams | fribbels/hsr-optimizer | `builds` | Works |
| Missions, order, prerequisites | Dimbreath/turnbasedgamedata (GitLab) | `quests` | Works |
| Enemy weaknesses, endgame cycles | Dimbreath/turnbasedgamedata (GitLab) | `activities` | Works |
| Upgrade materials and Credits | Mar-7th/StarRailRes | `resources` | Works |
| Levels, synthesis, Trailblaze Power per run | Dimbreath/turnbasedgamedata (GitLab) | `upgrades` | Works |
| How much a run drops | none found | the player | No permitted source |
| Player showcase | Enka.Network, then Mihomo | on request | Enka works, Mihomo see "Not tested live" |
| Warp rates and rules | Client data and in-game warp details | repo file | Works |
| Achievements: names, goals, which are secret | Mar-7th/StarRailRes | `achievements` | Works |
| Which achievements a player has | none found | the player | No permitted source |
| News and events | HoYoverse's in-game notice board | `news` | Works, no stated terms |
| Current banners and dates | The game's own notice board | every sync | Works |

## Mar-7th/StarRailRes

- **Content used:** `index_new/en/*.json` (characters, promotions, trace trees, paths, elements, relics, relic sets,
  affixes, light cones, properties) and `icon/`, `image/`.
- **Freshness:** `info.json` said 4.7.0, last commit 2026-11-12, the day 4.7 released. It has 99 character entries (10 of
  them Trailblazer variants) including the newest released one, Aventurine • Waveflair (1513). It gets a new
  version around release day, so there is a gap of hours to days. During that gap TrailNet shows the character
  as "missing" and uses the optimizer's basic entry if it is marked released.
- **License:** AGPL-3.0 for the repository. The content itself belongs to HoYoverse. TrailNet downloads it to your
  server at run time. The repo holds only small excerpts as test fixtures.
- **Limits:** served by raw.githubusercontent.com. One sync reads about 12 files and only downloads images it lacks.
- **Drop places:** `items.json` lists where each relic set comes from (`come_from`). Farm next uses that.
- **Gaps:** no missions, no drop odds, no trace priority, no "released" flag.
- **Achievements:** `achievements.json` has 1,993 (4.7), of which 806 are marked as hidden until earned. The names of the nine groups come from
  the client's table `AchievementSeries`. No version is stated per achievement. The fourth and fifth digit of an id follow the version
  that added it, which is a pattern and not a documented rule. TrailNet uses it to keep story texts back, and an id that doesn't fit waits for the
  newest story. Some achievements exclude each other, so having all of them may be impossible.

## fribbels/hsr-optimizer

- **License:** MIT, Copyright (c) 2024 Fribbels. The notice is in THIRD_PARTY_NOTICES.md and the app credits it.
- **Where the data is:** one file per character, `src/lib/conditionals/character/<group>/<Name>.ts`.
  - `scoring().stats`: substat weights from 0 to 1.
  - `scoring().parts`: accepted main stats for body, feet, sphere and rope.
  - `simulation().hardBreakpoints`: only the entries for SPD, as a speed target. Unreadable ones are left out.
  - `simulation().relicSets`, `.ornamentSets`: sets the optimizer accepts. Entries spread from
    `scoringConstants.ts` are alternatives, which TrailNet marks as such.
  - `simulation().substats`: substat order. `simulation().teammates`: the reference team.
    `leaderboardTeams`: more teams.
  - `defaultLightCone` in the exported config, and `src/data/game_data.json` for names and the `unreleased` flag.
- **Extraction:** the sync parses the TypeScript with tree-sitter and evaluates only literals, enum members, `X.id`,
  spreads of known constants and one filter form. It never runs the code. Anything else in a character's file makes
  that character "no recommendation" and is logged. Files are read at one commit, so a sync is reproducible.
- **Freshness:** last commit 2026-12-21. Beta characters exist in the files. Entries with `unreleased: true` are
  dropped, and so is any team or light cone that uses one.
- **Limits:** one GitHub API call per sync (60 an hour without a token) plus raw files for changed blobs only.
- **Gaps:** no trace priority, no written reasons, no patch version. The light cone list is what its reference builds
  use, not a ranking. TrailNet says so instead of inventing an order.

## Dimbreath/turnbasedgamedata

You asked for a permitted source for missions. No official list exists. The wiki's mission page lists chapters
without the graph, and other lists are on guide sites, which are ruled out. This public mirror of the client's
configuration tables is the project StarRailRes itself is built from.

- **Content used:** `MainMission`, `MissionChapterConfig`, `MissionVersionConst`, and the names of those
  rows from `TextMapEN` (61 MB, read once per change).
- **Schema:** each mission has `Type` (Main, Companion, Branch, Gap, Daily), `ChapterID`, `TakeParam` (mission ids and
  account level needed to start it) and `TakeOperation` (And, Or).
- **Freshness:** version constant 470, so 4.7. Last commit 2026-12-20.
- **License:** none stated. The mission list uses names, ids and order only. The Lore page shows the books and
  archive texts in it (see [Lore](#lore)).
- **Is it "game file access"?** I read that rule as "never touch your game installation". This is a public repository
  and nothing on your devices is read. If you meant it more strictly, remove `quests` from the module's
  sources. The copy of the list in the repo keeps working.
- **Release gate:** rows are accepted only while the version constant is at most the version StarRailRes reports.
- **Shaping:** steps that share a chapter and a title are merged into one mission. Rows without a title, or that
  only a script can start, are internal and dropped.

**Activities.** A second adapter reads the same repository for the Teams page.

- **Content used:** `Challenge…MazeConfig`, `Challenge…GroupConfig` and `ScheduleData…` for Memory of Chaos, Pure Fiction and
  Apocalyptic Shadow; `CocoonConfig`, `MappingInfo`, `StageConfig` and `MonsterConfig` for bosses and caverns. Only
  elements, dates and ids are kept. Place names come from StarRailRes.
- **Weaknesses:** the endgame tables list them for each side. For bosses they're the boss's own. Newer caverns list none, so
  TrailNet shows the elements at least half of the enemies there share, and says so.
- **Dates:** each region changes at 04:00 on its own server, so TrailNet shows days and no times. A cycle that hasn't started
  isn't published, even if the tables have it.
- **Limits:** GitLab answers 429 when files are read too fast, with an hour's wait. That is longer than a sync waits, so it
  stays an error until the next one. The adapter pauses between files, and fetches only after the tables changed.
  `StageConfig` is 26 MB.
- **Left out:** Anomaly Arbitration, calyxes and stagnant shadows. Choosing the weaknesses by hand works for those.

**Upgrades.** A third adapter reads the numbers behind the Upgrades page, checked on 2026-12-23.

- **Content used:** `ExpType`, `AvatarExpItemConfig`, `EquipmentExpType`, `EquipmentExpItemConfig` for levels, `ItemComposeConfig` for
  synthesis, `CocoonConfig` and `FarmElementConfig` for what a run costs, and two values from `ConstValueCommon`: EXP per Credit and
  how fast Trailblaze Power refills. Numbers and ids only. Names and drop places of materials come from StarRailRes.
- **Drop amounts:** the tables list what a place drops, but not how much. HoYoWiki doesn't say either, the wiki pages that might
  couldn't be read, and the other numbers found were on guide sites or without a source. So the player counts their own runs.

## Player data

**Enka.Network.** `GET https://enka.network/api/hsr/uid/<uid>`. Its API document asks for a custom User-Agent, no
enumeration of UIDs, and no repeat request before the returned `ttl` has passed. Errors: 400 wrong UID, 404 no such
player, 424 maintenance, 429 rate limited, 500/503 fault, 504 upstream timeout. A 429 may have no JSON body. The
document now covers Genshin and ZZZ in detail; the HSR response is described by its client libraries.

**Mihomo.** `GET https://api.mihomo.me/sr_info/<uid>?lang=en`, the raw form of the same showcase data. Used only when
Enka is down, never to get around its rate limit.

The proxy sends one request at a time, caches for the `ttl` (at least 60 s), backs off after errors, and serves the
last good answer, labelled, when the source is down.

## Warp rates

| Value | Character | Light cone | Status |
|---|---|---|---|
| Base 5-star rate | 0.6% | 0.8% | official |
| Rate including the guarantee | 1.6% | 1.87% | official |
| Guaranteed 5-star | 90 | 80 | official |
| Featured share | 50% | 75% | official |
| Soft pity curve | from 74, +6 points a pull | from 66, +7 points a pull | community estimate |

Your expected values are right. The client's own table `GachaTypeBasicInfo` states the 50 and 75, also for collaboration warps.
The other percentages are on the in-game warp details page, which has no public URL, so I checked them against the
wiki's transcription. HoYoverse's
[4.7 warp notice](https://www.hoyolab.com/article/47618004) confirms that the counter carries over between
warps of the same type and not to other types.

The soft pity curves were fitted to the official rate including the guarantee: they give 1.6% and 1.87%, and a test
checks that. The exact curve isn't published.

**The 56.25% alternative.** It follows from HoYoverse's
[4.4 notice](https://www.hoyolab.com/article/46135086), if the losing half of a character warp is an equal draw from
eight characters that can include the featured one. That's a reading and not a stated rate, so it's an advanced
setting labelled community estimate. The often quoted 78.125% for light cones has no source I could find, so it's left out.

## Banners

Read from the game's own notice board, described below, by `games/hsr/server/warps.py`:

- **Event warps** have a table with the period and the featured 5-star character or light cone.
- **Collaboration warps** without an end are described in a sentence. They're listed with no end date.
- **Which counter:** a warp counts as a collaboration warp only if the notice calls it one. The 4.8 warps with Ellen and Astra Yao
  are ordinary event warps and share the normal counter, as their notice says.
- **Kept after the notice is gone:** the first phase's notice disappears when the second starts, but some of its banners run on.
  The sync remembers those until they end, and keeps a banner's id when its dates move.
- **Names we don't have yet** stay hidden until the newest known story is finished, as in the news.

The notice for a phase usually appears only shortly before it. `games/hsr/content/banners.yaml` can hold what has been announced earlier,
taken by hand. The second half of 4.8 is there, from a secondary report of the official preview, and the file says so. The notice
replaces it as soon as it's out. A local file on the server wins over both. The client tables list banners with empty dates, and
the rest are guide sites, so neither is used.

## News and events

**HoYoverse's in-game notice board.** `getAnnList` and `getAnnContent` under
`https://sg-hkrpg-api.hoyoverse.com/common/hkrpg_global/announcement/api/`, checked on 2026-12-22. It's what the game client shows
under Notices: version notes, events, warps and mission descriptions.

- **Access:** public, without login, cookie or key. It isn't documented and states no terms, so it may change without
  notice. TrailNet makes two requests per sync. The server expects a player id, and without one it returns a single notice.
  TrailNet always sends `uid=1`, which belongs to nobody, and never yours.
- **Schema:** the list has `ann_id`, `title`, `start_time` and `end_time`. The content is HTML made for the client.
- **Times:** `<t class="t_gl">` is the same moment everywhere, given in UTC+8. `<t class="t_lc">` is the server's own time.
  The list doesn't say which kind its `end_time` is, so the sync looks for the same time in the text. TrailNet uses the Europe server.
  The results match the banner dates from the 4.8 preview.
- **Event dates:** read from the "Event Period" lines of the version notes. "After the Version X update" becomes the start of
  the maintenance plus the length it states.
- **Left out:** the store notice, lines about paid offers, pictures (they can't be checked for spoilers) and links, which only work
  inside the game.
- **Spoilers:** `games/hsr/content/news.yaml` sorts notices by title. Names of characters, light cones, sets, missions and places follow
  their own rules. All other text in story, event and version notices waits until the newest known story is finished,
  except lines listed there as harmless. Event names aren't treated as story, but follow the rules for any name in them.
- **Gaps:** only what's on the board now, with no archive. HoYoLAB's news list has more, but wasn't reachable from the build environment.
- **Not used:** no guide sites, no news aggregators, no HoYoLAB account.

## Not tested live

- **Mihomo:** it only answered "Queue timeout" on 2026-12-22 and 2026-12-23, so the fallback has only run on saved answers.
  Enka.Network works: on 2026-12-23 a real showcase of eight characters imported completely, and all 240 relic stats
  matched the values Enka calculates itself.
- **The optimizer's file list:** the build environment couldn't use GitHub's API for that repository. The "Live sources" workflow
  on GitHub runs the complete sync against every real source, weekly and after each change to an adapter.

# Zenless Zone Zero

Checked on 2026-12-23 by fetching each source and reading real responses. Game version on that day: 3.4.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Agents, W-Engines, drive discs, stats, images | EnkaNetwork/API-docs, `store/zzz` | `resources` | Works, has 3.4 |
| Recommended sets, main stats, substats, skill order, partners | ZenlessData: the game's own recommendations | `builds` | Works, at 3.2 |
| Costs, EXP, bosses, Routine Cleanup stages | ZenlessData | `upgrades` | Works, at 3.2 |
| Story chapters | ZenlessData | `quests` | Works, at 3.2 |
| Achievements | ZenlessData | `achievements` | Works, at 3.2 |
| Which achievements a player has | none found | the player | No permitted source |
| News, events, channel dates | HoYoverse's in-game notice board | `news` | Works, no stated terms |
| Player showcase | Enka.Network | on request | Only run on made-up answers so far |
| How much a run drops, weaknesses in Shiyu Defense and Deadly Assault | none found | the player | No permitted source |

## EnkaNetwork/API-docs

- **Content used:** `avatars`, `weapons`, `equipments`, `property` and `locs` (English) from `store/zzz`, and images from
  `enka.network/ui/zzz/`. The repository documents those addresses for this use. The small portrait on the Agents page has
  no documented address. It's the same name with `IconRoleSelect`, and all 65 agents had one.
- **License:** none stated for the data. The content belongs to COGNOSPHERE.
- **Stats:** base, growth per level, promotions and Core Skill, in the form the documentation explains. TrailNet adds them up as
  described there. A W-Engine's values were compared with the game's.

## ZenlessData

The repository `malu-no996/ZenlessData` on GitHub mirrors the client's configuration tables. The rule about game files is read as for Star
Rail: nothing on your devices is touched.

- **Why it, for builds:** the game recommends drive discs and skills for each agent on their own screen, and those recommendations are in
  the tables. The open-source tools found instead credit a guide site, so they're out.
- **Column names** are scrambled in every version. The adapters find a column by a few rows whose values are known (`KNOWN` in each file).
  If a row no longer matches, the sync fails and the last good copy stays.
- **Partners:** who sets off an Additional Ability is read from the ability's text. The table doesn't say who has a Defensive Assist, so
  TrailNet counts Defense agents only.
- **License:** none stated, asks for credit. Ids, numbers, names, the ability's condition and achievement texts are used, and no dialogue. The Lore
  page shows the texts named under [Lore](#lore).
- **Achievements:** `AchievementTemplateTb` has 815, of which 2 have no text yet and are left out. No column was found that marks secret ones.
  The Steam version (app 4162040) has no achievements: its store page doesn't list them as a feature, and Steam's public list for it is empty
  (2026-12-23). If it gets them, `steam` in `game.json` turns on the automatic part, once Steam's names are matched to these ids.
- **Freshness:** the GitHub copy is at 3.2, so agents from 3.3 and 3.4 have stats but no recommendation, costs or partners yet. The
  original is on another site, whose robots.txt keeps programs away from raw files, so TrailNet doesn't use it.

## Notices and channels

The same kind of board as Star Rail's, at `https://sg-announcement-static.hoyoverse.com/common/nap_global/announcement/api/`, with the
same precautions: two requests per sync and `uid=1`.

- **Times** are written out, with "(server time)" or "(UTC+8)" behind them. TrailNet uses the Europe server.
- **Channels:** `games/zzz/server/warps.py` reads one period per notice and a sentence for each featured agent or W-Engine.
- **Robin and Kafka** are guests from Star Rail. The 3.4 notice says that Robin's channel shares the count of all Exclusive Channels, and the
  calculator treats Kafka's the same until its notice is out.
- **The second half of 3.4** isn't on the board yet. Alice's and Kafka's dates in `games/zzz/content/banners.yaml` come from secondary reports, and
  the file says so.
- **Left out:** store notices, the City Fund, events that reward topping up, and lines about prices.

## Channel rates

| Value | Agent | W-Engine | Status |
|---|---|---|---|
| Base S-Rank rate | 0.6% | 1% | official |
| Rate including the guarantee | 1.6% | 2% | official |
| Guaranteed S-Rank | 90 | 80 | official |
| Featured share | 50% | 75% | official |
| Soft pity curve | from 74, +6 points a pull | from 65, +6 points a pull | community estimate |

The percentages are on the in-game details page, which has no public URL. The file links to a page that quotes it. That the count carries over
is in HoYoverse's own notice.

## Lore

Apart from the short films below, what stands on the Lore page is the games' own text, word for word. Your server downloads it during a sync, like the pictures. None of it is
in this repository, and the test fixtures for it are invented.

| Game | What | From |
|---|---|---|
| Star Rail | Bookshelf books, archive entries, character stories, relic stories, the mission log and Herta's notes on the Aeons | turnbasedgamedata, with the English text map |
| Zenless Zone Zero | Hollow manual pages, agent files, film descriptions, drive disc liner notes and letters | ZenlessData, with the English text map |

- **When a text opens** is decided in `games/*/content/entries.yaml`. Books wait for the end of the story they came out with. Archive entries use
  the condition the game itself has. Each part of the mission log waits for its own mission. On top of that, a text waits for every
  character, place and system it names, by the same list that hides them in news.
- **What isn't placed isn't published.** Books from a later version stay out until someone adds their range, and `trailnet check` stays green.
- Left out because nothing says when they are safe to read: light cone texts, loading screens, dialogue, Inter-Knot posts and beta content.
- Placeholders are filled in without knowing the player: "Trailblazer" for the name, and they or them where the game asks for a gender.
- Five introductions for Zenless (`games/zzz/content/lore`) are written by AI, because the game has no text of its own to read about those
  basics. They are drafts until a person has reviewed them.
- **Short films** (the shelf `shorts`) are official videos from the YouTube channels [Honkai: Star Rail](https://www.youtube.com/channel/UC2PeMPA8PAOp-bynLoCeMLA)
  and [Zenless Zone Zero](https://www.youtube.com/channel/UC2SpC8rL9LaeQriE4YNdyzA), checked on 2026-12-23. Star Rail has the playlists "Animated Shorts",
  "Myriad Celestia Trailer" and "Improv Tour Trailer" and the opening scene. Zenless has "Character Short Animation", "Character Teaser", "Cutscene", one film about Eridu and
  one of Section 6. The first 88 films allowed embedding that day. For the opening scene, the "Improv Tour", the cutscenes and Section 6 it was checked for two only.
  Left out: an advert for a concert and one for makeup, version trailers, music videos, character demos, the recap for Zenless's first anniversary, and Zenless's
  "The Final Journey", which belongs to version 3.3, a part of the story TrailNet doesn't know yet.
- Where a film belongs was worked out from its description, the mission log, the character stories, reports in the press and the version it came out with. Where that left
  a doubt, the film waits for the end of its chapter. A source with only a month has the date from the press. The texts beside the films are written by AI from
  the same sources, and not from watching the films. They are drafts until a person has reviewed them.
- Only the id and the length of a video are stored. Pressing play loads it from `www.youtube-nocookie.com`, the only outside site the pages may show. YouTube then
  sees your internet address and the address of your TrailNet server, without the page, because its player refuses to work without that.
- The texts belong to COGNOSPHERE and HoYoverse. The page says so under each one, with the source and the time of the last sync.

# Red Dead Redemption 2

Checked on 2026-12-23. The game names no version anywhere these sources could tell, so pages say "game version unknown".

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Collectibles, legendary animals and fish, sights | jeanropke/RDOMap | `markers` | Works |
| Where animals, fish and plants live | jeanropke/RDOMap | `wildlife` | Works, recorded in Red Dead Online |
| Announcements | Steam, `ISteamNews` | `news` | Works, no key. Mostly monthly bonuses in Red Dead Online |
| Roads, railways, outline of the land | jeanropke/RDR2CollectorsMap and RDOMap | repo file, by `tools/ground.py` | Works, the outline is an estimate |
| Missions and their order | Red Dead Wiki and GTABase, compared | repo file | Names and order only |
| What counts for 100% | Red Dead Wiki, PowerPyx, GamesRadar, compared | repo file | Numbers only |
| Achievements: names and goals | PowerPyx and rdr2.org, compared | repo file | Names, and goals in our own words |
| Player progress | Steam's public achievements, or the name of a PC save | Steam by itself once connected, a save on request | See below |

## RDOMap

- **License:** Unlicense, so public domain. Last change 2026-11-14. Its map tiles belong to Rockstar or to other sites and are not used.
- **Legendary animals and fish** have one marker each, the middle of a larger area. The page says so. RDOMap has 15 legendary fish, the goal is 13.
- **Wildlife** is recorded in Red Dead Online, which shares the map. Each page says that numbers and spots can differ in the story. The
  records are reduced to squares of one map unit, and those outside the reachable map are dropped.
- **Not found under a usable license:** cigarette cards are in an Apache-2.0 project, not added yet. Treasure maps, strangers and rare weapons
  have no open source, and the sites that have them don't allow reuse.

## Map pictures

Rockstar's own tiles are not used, committed or loaded. The ground is drawn from recorded coordinates.

## Player data

- **Steam:** `steamcommunity.com/id/<name>/stats/1174180/?xml=1`. No key, no login. Once a player has connected a profile, their app asks when it's
  opened and then about once an hour, and the server keeps an answer for five minutes. Only the ids and dates of unlocked achievements are
  kept, not the name shown there or the picture. They count every playthrough on the account, so the player confirms before the story progress changes.
  Checked with real answers on 2026-12-23: all 51 ids and names agree with Steam's, and dates were read from public profiles of other games. A profile that isn't public answers with `privacyState` and no
  list, and one without stats for the game can get a web page. Both are reported as private. Some games have a name in their address, such as
  `stats/Portal2`. Steam redirects there and drops `xml=1`, so the lookup asks for it again.
- **PC save:** the first 260 bytes hold the name shown in the game's list of saves, unencrypted. The browser reads them on the player's device, and
  nothing is uploaded. That the name is the last *finished* mission comes from two independent projects that read saves. The rest of the
  file is encrypted with a key inside the game's program, so TrailNet doesn't open it.
- **Consoles:** no public source found. Rockstar's Social Club was not checked in detail.

## Spoilers

Graves name who dies, so they need the end of the main story. The south-west opens then too, and is hidden until that point with everything in it.
Later missions stay hidden one after the other. The game allows some in another order, and sources disagree on where Chapter 5 ends.

# Fortnite

Checked on 2026-12-23, game version 44.10, Infinite: Season 1.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Map picture, places and their coordinates | Fortnite-API.com `/v1/map` | `map` | Works, no key |
| Item shop, prices, end dates, pictures | Fortnite-API.com `/v2/shop` | `shop` | Works, no key |
| What's new, as the game says it | Fortnite-API.com `/v2/news/br` | `news` | Works, no key. Messages that sell something are left out |
| A player's matches, wins and eliminations | Fortnite-API.com `/v2/stats/br/v2` | on request | Needs a free key, see "Player data" |
| Season dates, map scale | Epic's news, and measured on the map | repo file | By hand, every season |
| Longer quests of the season | Guides, compared | repo file | By hand, every season |
| Save the World trophies | Two public lists, compared | repo file | Names, and goals in our own words. Not compared with Epic's own page |
| Achievements and quest progress of a player | none found | the player | Epic publishes neither |

## Fortnite-API.com

- **License:** none stated. A community service that is not Epic's. Names and pictures belong to Epic Games.
- **The shop** changes at 00:00 UTC, so the host tool syncs once more after 00:10 UTC. A first sync downloads about 270 pictures. Pictures
  that are no longer in the shop are deleted after two weeks. Album art of jam tracks comes from another host and isn't loaded.
- **The map picture** is downloaded by your server, never committed. `content/season.yaml` holds its middle and width in the game's units. They come
  from fitting nine place names printed on Epic's own labelled map, all within one of its 2048 pixels.

## When a season ends

Update `season.yaml`, `checklist.yaml` and the guides. Places that would land outside the new picture are left out, the server's log says so, and the scale has to be
measured again. The shop, the picture and the names update by themselves.

## Player data

- By display name on Epic, PlayStation or Xbox, for this season and all time. The player needs "Public Game Stats" on in Fortnite. No login.
- The server's owner enters a key from dash.fortnite-api.com once, in the app. It stays in the server's database and is never sent back to a browser.
- **Not tested live:** only the refusal without a key was seen. The rest follows the service's documentation and runs against invented answers.

# Warframe

Checked on 2026-12-23.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Warframes, weapons, companions, their parts and pictures | WFCD's `@wfcd/items` on npm, pictures from its GitHub repository | `items` | Works |
| What drops where | Digital Extremes' public drop tables, as JSON by WFCD's warframe-drop-data | `drops` | Works |
| Star chart, mastery of each place, lore texts | `warframe-public-export-plus` on npm | `codex` | Works |
| Names of places, missions and modifiers | WFCD's warframe-worldstate-data | `nodes` | Works |
| What each update added | Steam's announcements, `ISteamNews` | `news` | Works, no key. Only titles and headings, see below |
| Open fissures, Sortie, Archon Hunt, Baro Ki'Teer | The game's own world state | on request | Works, seen on 2026-12-23: every place, mission and modifier of that evening was known |
| A player's ranks and places | The game's own public profile | on request | Works for an account that doesn't exist. A real one is read as in published examples, not yet tried live |
| Achievements: names and goals | Steam's list, compared | repo file | Works |
| Which achievements a player has | Steam's public profile data | on request | Works, see TrailNet's Steam sync |
| Quests and their order | The game's quest list, compared with the wiki | repo file | By hand, with every new quest |

## What gives mastery

- A Warframe, a companion or a vehicle gives 200 for each rank and a weapon 100. Most stop at rank 30, and Necramechs, Kuva, Tenet and Coda weapons at 40.
- A place on the star chart gives its own amount once, and once more on the Steel Path. A junction gives 1,000 and a rank of an intrinsic 1,500.
- Mastery Rank n needs 2,500 × n², and each Legendary rank after 30 another 147,500.
- Things nobody can get any more count only for players who have them (`content/mastery.yaml`).

## Drops

- Chances are those of an intact relic. Refining moves them by the game's fixed steps, so TrailNet works those out itself.
- A few enemies are listed without a chance. Those rows are left out.
- Whether a relic is in the vault isn't stated anywhere. TrailNet says so when no mission drops it.

## Live data

The server asks the game when somebody has the page open, and one answer serves everyone for a minute and a half. Nothing asks in the background.

## Player data

- By account id, which the player finds on a page of warframe.com while signed in there. TrailNet reads the id from what they paste, in the browser, and drops the
  rest. It never sees a password or a cookie.
- The game's server blocks whoever asks often, so an answer is kept for an hour.
- Quests aren't in the profile. Some places open only after a quest, so having been there proves it. TrailNet offers to mark those and never does so by itself.

## Spoilers

`content/spoilers.yaml` holds words and places with the quest that has to be finished first. It's checked against names in the whole drop table. When an update brings
new enemies, places or weapons that give something away, add them there.

## Steam's announcements and pictures

- `api.steampowered.com/ISteamNews/GetNewsForApp/v2/`, for Warframe, Red Dead Redemption 2, No Man's Sky, Grand Theft Auto V, ARK, Destiny 2, Stardew Valley and Skyrim. TrailNet keeps titles, dates, links and headings, never the text,
  because it can give the story away. A heading in Warframe's updates that names something without a rule waits for the newest quest.
- The picture on a game's card is its library artwork, `shared.fastly.steamstatic.com/store_item_assets/steam/apps/<app>/library_hero.jpg`. Checked for all eight games on 2026-12-23.

# No Man's Sky

Checked on 2026-12-23, with the game at 7.16.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Items, refining, cooking, prices, glyphs | rdlu/nms-items-interface on GitHub, read from the game's files | `recipes` | Works, at 7.14 |
| Crafting, symbols, colours, lore texts | `assistantapps-nomanssky-info` on npm | `assistant` | Works, at 6.1. See the gaps |
| Pictures | The Assistant app's GitHub repository | with `assistant` | Works. 5 of 1,976 things have none |
| Names in a save file | MBINCompiler's `mapping.json`, from its latest release | `saves` | Works, at 7.15 |
| What each update added | Steam's announcements for titles and dates, `content/updates.yaml` for what's in them | `news` | Works. The second half is by hand |
| A player's things, bases, blueprints and glyphs | The player's own save, read in the browser | on request | Built after the format as MBINCompiler and other editors describe it, not yet tried with a real save |
| Achievements: names and goals | Steam's list | repo file | Works |
| Which achievements a player has | Steam's public profile data | on request | Works, see TrailNet's Steam sync |
| Missions and their order | The wiki, compared with three walkthroughs | repo file | By hand, with every new mission |

## Recipes

- The two sources have different ids and share only names, so things are matched by name. Things the game gives the same name count as one.
- Crafting comes from 6.1, so what was added later has refining and cooking but may lack its crafting recipe. The plan then says to find or buy it.
- A time is one run in one machine, from the game's files.
- The plan crafts what can be crafted and gathers raw materials. Refining is the player's choice, since it needs a machine and time.

## Saves

- Steam, GOG and Mac saves are LZ4 blocks around JSON with shortened names. `web/save.ts` unpacks and reads them, and the file never leaves the browser.
  Checked against files packed by the real LZ4 library.
- What's stored: amounts per item, known blueprints, glyphs, and name, address and size of the player's own bases. An expedition's inventory isn't counted.
- Saves from the Xbox app are packed differently and can't be read yet. Consoles and iOS don't give theirs out.
- What the player typed counts before what the save says, and loading another save never removes glyphs or notes.

## Spoilers

`content/spoilers.yaml` holds names with the mission that has to be finished first, for things and for the game's texts. A thing the player has is
always shown. That _They Who Returned_ and _In Stellar Multitudes_ need other missions first comes from walkthroughs, not from the game's files.

## Not used

- NMSE's data: it says that what it takes from the game isn't meant for other tools.
- bradhave94's recipe lists: no license.

By hand after a big update: `updates.yaml`, `quests.yaml`, `spoilers.yaml` and `achievements.yaml`.

# Grand Theft Auto VI

Checked on 2026-12-23, five weeks after release, with the game at 1.003.001. It's only on PlayStation 5 and Xbox Series, so there's no Steam page and no PC save.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Collectibles, stunts, races, robberies | fbritoferreira/gta6 on GitHub (Open GTA 6 Map) | `markers` | Works |
| Land, roads, rails | The same project | `ground` | Works |
| Missions and their order | Leonida Log, compared with PC Gamer and GameRant | repo file | Names and order only. Optional ones mostly from Leonida Log alone |
| What counts for 100% | PowerPyx, games.gg and Leonida Log, compared | repo file | Numbers only |
| Trophies: names and goals | gta6info.com, theclick.gg and Leonida Log, compared | repo file | Names, and goals in our own words |
| What each update fixed | Rockstar Support | `content/updates.yaml` | By hand, there is no feed |
| Player progress | None | | See below |
| Lore | None | | See below |

## Open GTA 6 Map

- **License:** CC BY 4.0 for its data, credited on the map page. The license leaves out Rockstar's names, map art and screenshots. TrailNet takes only kinds, names and
  coordinates. The descriptions stay behind, since they can give the story away.
- **Where it comes from:** land and rails were traced from the map Rockstar gave out to print, and roads from the game's own map. They're reduced to lines and drawn in
  TrailNet's style. Each server downloads them, and they aren't in this repository. The project doesn't say where most of its markers come from.
- **How good it is:** compared on 2026-12-23 with a second, separately kept map (GTAVIMap, used for nothing else). Of the hoops, flamingos, banks, street art, shooting ranges and stores, 91 to 100%
  are within 50 metres of each other. Trading cards, bridges and WAiNK scans agree for 80 to 86%, and knife flights for 60%. The drone trials are marked differently there.
- **Counts:** the four kinds of stunt add up to the 397 the game counts. Cards, magazines and WAiNK scans have more spots than the game counts, so ticks there don't count on the checklist.
- Ids stay the same when the project adds places. Flamingos, wrecks, hoops, doubloons and meteorites within 11 metres of each other count as one.

## No sync

- **PlayStation and Xbox** give trophies only to someone who signs in. TrailNet takes no logins.
- **Rockstar** has no public page or API with a GTA VI player's progress.
- **Saves** are encrypted and tied to the console account.

## Lore

No source with the game's own texts allows using them, so there is no Lore tab yet.

## The picture on the start page

The game's official picture in the PlayStation Store, downloaded by the server from `image.api.playstation.com`. The address couldn't be reached where this was built, so it's untested.
If it fails, the card has no picture and everything else works.

# Grand Theft Auto V

Checked on 2026-12-23. The story, GTA Online, and both editions on Steam: Enhanced (3240220) and Legacy (271590).

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Story collectibles, stunt jumps | dudleydehenau/GTAV-Archipelago on GitHub | `story` | Works |
| Bridges, knife flights | nikankad/GtaVEditor on GitHub | `story` | Works |
| Collectibles in GTA Online | sruckstar/CollectiblesV on GitHub | `online` | Works. No license stated |
| Roads, rails, the land drawn from them | DurtyFree/gta-v-data-dumps on GitHub | `ground` | Works. The coast is an estimate |
| Vehicles | The same dumps | `vehicles` | Works. Names, makers, kinds and seats |
| Lore | gta.wiki, through its API | `lore` | Works, no key |
| Announcements | Steam, `ISteamNews` | `news` | Works, no key |
| Missions and their order | GTA Wiki and iskwipi/gtav-hunder, compared | repo file | Names and order only |
| What counts for 100% | The same two, compared | repo file | Numbers only |
| Achievements | Steam's ids, names from GTA Wiki | repo file | Names, and goals in our own words |
| Player progress | Steam's public profile, or the name of a PC save | the player | See below |

## The map

- One unit is 20 metres. No source with a usable license has the coast, so the land is what lies near a road, without the lanes boats take. The map page says so.
- The collectibles are coordinates from mods and save tools. TrailNet publishes them with numbers for names, and every server downloads them itself.
- Radio antennas aren't on the map, because that event in GTA Online ended in December 2020.

## Vehicles

The dumps' top speeds are far from what players measure, so they stay out. Trains and trailers do too.

## Progress

- **Steam:** the server asks for both editions and joins what they answer. Ten achievements belong to a mission, and four prove a whole set on the map.
- **A PC save** (`SGTA5` and a number): its first bytes hold a version of 1 and the name the game lists it under, with the last mission and the percentage. The rest is
  encrypted, and TrailNet doesn't open it. The exact form of that name was never checked with a real file.
- **Rockstar's Social Club** needs a login, so it isn't used, and neither are the consoles. That leaves GTA Online's collections to be ticked by hand.

## Lore

The texts are the game's own, written out by the wiki: radio bulletins, articles, posts, a letter and the Epsilon Tract. Each server downloads them, and none are in this
repository. An article waits for the mission the wiki says it appears after, and one without a known mission is left out. The profiles don't say when each post appeared, so they
wait for the end of the story.

By hand after an update: `updates.yaml`, and `checklist.yaml` and `achievements.yaml` if the game gets new collections or achievements.

# ARK: Survival Ascended

Checked on 2026-12-23, with the game's values at 97.0.1.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Creatures: stats, taming, breeding, food | cadon/ARKStatsExtractor on GitHub (ARK Smart Breeding) | `creatures` | Works, 273 creatures |
| Pictures and colour masks | arkutils/species-images on GitHub | `pictures` | Works, 254 creatures have one of this game |
| Guardians and artifacts | Gamesomg, compared with other lists | repo file | Names, places and what's needed |
| Achievements | Steam's list | repo file | Names, and goals in our own words |
| Updates | Steam's announcements | `news` | Works. What each one added is in `content/updates.yaml`, by hand |
| Server rates | `cdn2.arkdedicated.com/asa`, the files the official servers read | `rates` | Works |
| Lore: explorer notes | The ARK Official Community Wiki, ark.wiki.gg | `lore` | Works, 845 notes |
| Player progress | Files the game exports, and Steam | | See below |

## ARK Smart Breeding

- **License:** MIT. Values for this game are only what differs from Survival Evolved, so both files are read and laid over each other.
- **Gaps:** about 70 newer creatures have no food in it yet. Their page says so. Those with a task of their own, or that are only raised from an egg, have no food either.
- **How good it is:** taming a level 150 Rex takes 17 Exceptional Kibble and 58 minutes, and a Dodo grows up in 15 hours and 26 minutes, as in other calculators.
- The game's own taming multiplier of 4 is part of the sum, as in ARK Smart Breeding, and isn't in the files.

## Pictures

MIT for the project, artwork by Studio Wildcard. Each is a grey picture with a mask that says which part has which of a creature's six colours, so TrailNet can paint a
player's own creature in the browser.

## Files from the game

The export option in a creature's menu writes `DinoExport_<id>.ini` in `ShooterGame/Saved/DinoExports`. It has the creature's class, level, stats, colours, imprint, mutations and age. It also
has the names of its tamer and tribe, which TrailNet doesn't keep. The layout was taken from ARK Smart Breeding's reader. **It hasn't been tried with a file from the game itself yet.**

## Explorer notes

- **License:** the wiki is CC BY-NC-SA 4.0, and the notes themselves are Studio Wildcard's. Each server downloads them for its own players. They aren't in this repository, whose fixtures are invented.
- One request asks which pages changed. Only then are the 19 pages downloaded, in one more.
- Notes in Latin, Chinese and hieroglyphs come with the wiki's English translation, and that's the one shown.
- `content/entries.yaml` puts them in sets of ten or so, and says after which guardian each set opens. Names in `content/spoilers.yaml` make a single note wait longer.
- Left out: the notes of Genesis Part 2 and its Chronicles, which aren't in this game yet, and notes the wiki lists as not canon.

## Rates of the official servers

`dynamicconfig.ini` for the usual servers, and one more file each for Small Tribes, Arkpocalypse and Conquest. Studio Wildcard changes them for events, so they're read at every sync.

Not used: save files (the player's own server only, hundreds of megabytes), and anything about other people's servers. The game has no public page or API with a player's creatures.

By hand after a big update: `updates.yaml`, `checklist.yaml`, `achievements.yaml`, `story.yaml` and `entries.yaml`.

# Destiny 2

Checked on 2026-12-23. The last content update was Monument of Triumph, on 2026-06-09.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Titles, their Triumphs, catalysts | Bungie's manifest, `www.bungie.net/Platform/Destiny2/Manifest/` | `triumphs` | Works without a key, 42 seals |
| Exotics, weapons and the perks they can roll | Bungie's manifest | `arsenal` | Works, 282 Exotics and 765 weapons |
| Lore: books, and the texts of Exotics | Bungie's manifest | `lore` | Works, 108 books |
| Which season an item came with | Destiny Item Manager's `d2-additional-info` on GitHub | `seasons` | Works. Decides when an Exotic's text opens |
| Updates | Steam's announcements | `news` | Works. What each one added is in `content/updates.yaml`, by hand |
| Campaign missions, raids and dungeons, books in order | Compared in public lists | repo file | Names, and places |
| Achievements | Steam's list | repo file | Names, and goals in our own words |
| Player progress | Bungie's API, by Bungie Name | | Needs a key. **Not tried with a real key yet** |
| Xûr's stock, and raids with a weekly challenge | Bungie's API | | Needs a key. **Not tried with a real key yet** |

## Bungie's manifest

- **License:** Bungie's terms for its API. The texts and pictures are Bungie's, so each server downloads its own. The fixture has invented lore.
- The table of items alone is about 200 MB. Tables are read row by row, and only when the manifest's version changed.
- **Weapons:** the newest version of each name. Left out: older versions, the Adept and Timelost ones, and those that always have the same perks.
- **Gaps:** about 230 of the weapons have no source in the tables. Where the game shows a rule instead of a source, TrailNet shows nothing. Triumphs that the game keeps
  secret are counted, and shown when the player asks.

## A player, and this week

- The key is free, from [bungie.net/en/Application](https://www.bungie.net/en/Application). Only the server has it, and sends it to `www.bungie.net` alone.
- `SearchDestinyPlayerByBungieName` finds the player, on the platform they chose for Cross Save. `Profile` then gives Triumphs (900) and Collections (800). No sign-in is
  needed, unless the player made these private at bungie.net.
- `Vendors` says what Xûr (2190858386) sells, and `Milestones` which raids have a challenge this week. Without a key, the page still counts down to the reset and to Xûr.
- What a player's Triumphs say about finished campaigns is offered, and never marked without asking. The proof for each campaign is in `content/story.yaml`.

Not used: sign-in with Bungie, which would add the vault and need a public web address, and light.gg or other sites with recommended rolls.

By hand after a big update: `story.yaml` (missions and proof), `titles.yaml`, `week.yaml`, `entries.yaml`, `spoilers.yaml` (seasons and terms), `updates.yaml` and `achievements.yaml`.
A seal without a place shows under Other. A book without a rule isn't shown. Bungie has said that the campaigns that left the game return in roughly 2027 to 2028.

# Stardew Valley

Checked on 2026-12-23. The game is at 1.6.15.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Things to ship, catch, donate, cook and craft | `stardew-valley-data` on npm | `valley` | Works: 154, 72, 95, 81 and 149 |
| People, gifts, bundles, crops, festivals, monster hunts | The same package | `valley` | Works |
| Lore: lost books, secret notes, journal scraps | The same package | `valley` | Works, 36 texts |
| Pictures | The same project on GitHub | `valley` | Works, every thing has one |
| Updates | Steam's announcements | `news` | Works. What each one added is in `content/updates.yaml`, by hand |
| Achievements | Steam's list | repo file | Names, and goals in our own words |
| Player progress | The player's save, and Steam | | See below |

## stardew-valley-data

- **License:** MIT for the project. The names, texts and pictures are ConcernedApe's, so each server downloads them for its own players. The repository only has a small excerpt as a
  fixture, whose books and notes are invented.
- One request asks for the newest version. Only then is the archive downloaded, and its checksum has to be the one npm states.
- **By hand, in `content/game.yaml`,** because the package doesn't have it: the weights of perfection, where to find the stardrops, how many monsters each hunt asks for and where they
  live, which people wait for a step of the story, and where a few recipes come from.
- The package gives Pierre's price for the seeds of Broccoli, Summer Squash and Powdermelon, which aren't in its list of Pierre's goods. TrailNet says they're found, not sold.
- Notes that are only a picture, and a few that spoil more than they tell, aren't in the Lore tab.

## Saves

The player chooses the file of their farm, and the browser reads it. It's XML, or the same packed with zlib. TrailNet keeps which things are done, hearts, bundles, skills, hunts and the
date. Nothing else is kept, and the file is never uploaded. **It hasn't been tried with somebody's real farm yet,** only with small public test files and made-up ones.

A farm with mixed bundles has its own list of them, in the save. TrailNet shows that list once a save is loaded, and the usual one until then.

## Not used

The official wiki. Its robots.txt refuses AI crawlers, so nothing here was read from it.

By hand after a big update: `game.yaml`, `updates.yaml`, `achievements.yaml`, `spoilers.yaml` and `entries.yaml`.

# The Elder Scrolls V: Skyrim

Checked on 2026-12-23, with the Special Edition at 1.7.99.

| Need | Source used | Synced by | Status |
|---|---|---|---|
| Places and where they are | The Elder Scrolls Wiki, elderscrolls.fandom.com, its seven map templates | `places` | Works, 325 places |
| Ingredients and their effects | The same wiki, a page for each | `alchemy` | Works, 112 ingredients |
| Lore: the game's books | The same wiki, `Category:Skyrim: Books` | `books` | Works, 631 texts, of which 218 are used |
| Quests, collections | The same wiki | repo files | Names and order, and hints in our own words |
| Achievements | Steam's list | repo file | Names, and goals mostly in our own words |
| Updates | Steam's announcements | `news` | Works. What each one added is in `content/updates.yaml`, by hand |
| Player progress | Steam, and a save from a PC | | See below |

## The Elder Scrolls Wiki

- **License:** CC BY-SA 3.0 for what its editors wrote. The books are Bethesda's own texts. Each server downloads them for its own players. They aren't in this repository, whose fixtures are invented.
- The map templates place each marker on a part of one picture. TrailNet joins the parts, and draws its own ground under them. The game's map picture isn't used.
- **Gaps:** Solstheim, Blackreach and the other places with a map of their own aren't on it. Books from the Creation Club aren't used.
- One round of requests asks which book pages changed. Only then are all of them downloaded again.
- `content/entries.yaml` says which books are shown, in what order, and after which quest some of them open. Names in `content/spoilers.yaml` make a part of a book wait.

## Saves

A save (`.ess`) has a header with the character's name, level and place, a picture, and a body that the Special Edition packs with LZ4 or zlib. The first part of the body has the numbers from the game's own page of
statistics. TrailNet reads those in the browser, keeps the eight it shows, and skips everything else. The layout was compared with the reader in `@gsrjs/skyrim` (MIT). **It hasn't been tried with a save from the game itself yet.**
Which quests are finished is in a part of the file that TrailNet doesn't read. Achievements on Steam can set them instead, through `content/steam.yaml`.

Not used: UESP, because it doesn't let programs read its pages.

By hand after an update: `updates.yaml`, and `achievements.yaml` if there are new ones.
