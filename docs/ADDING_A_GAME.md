# Adding a game

A game is one directory under `games/`. The core finds it by itself and has no code for any particular game. The smallest complete
example is `testing/games/lanternfall`, an invented game without gacha or relics that the tests use.

```
games/<id>/
  game.json            id, name, capabilities, theme accent, legal notice
  server/__init__.py   module = ServerModule(...)
  web/index.ts         export default defineGame({...})
  content/             YAML files, and guides/*.md
```

Games that work alike can share code in `games/shared`: the pull calculator, planner, news, build history and upgrades in `web/`, and notices,
channels and reminders in `server/`, imported as `trailnet_shared`. It knows no game. Each one passes in its own words and rules, as
`games/zzz/web/pulls.tsx` does. The core doesn't depend on it.

Only code in this repository runs. Nothing is loaded at run time, and a new module ships with the next release.

## game.json

`id` has to match the directory. `capabilities` lists what the game has: `roster`, `build-check`, `account-import`, `pull-calculator`, `pull-planner`,
`farming`, `upgrade-planner`, `team-builder`, `news`, `map`, `checklist`, `finder`,
`achievements`, `guides`, `progress`. The app shows only pages whose capability is listed.

## Achievements

Every game should have them. The core has the page, the ticks, the overview on the start page and the Steam part, so a module has no code for the web:

1. List the capability `achievements`.
2. Return a file `achievements` from `build`, from a source or from `content/achievements.yaml`:

```yaml
groups: [{ id: sea, name: Out at sea }]
items:
  - { id: crossing, group: sea, name: Dry feet, about: Cross without a boat, req: reef }
manual: Why it can't be automatic, shown to the player     # only for a game without a source for it
version: "4.7"                                             # or list: { label, url, checked } for a list kept by hand
```

3. If the game's Steam version has achievements, put its app id in `game.json` as `"steam": 1174180`, and use Steam's own names for them as ids, in lower
   case. Then they fill in by themselves for whoever connects a profile. A Steam profile is connected once for all games.

An item can have `req` (what has to be finished), `refs` (entries that have to be known, such as `char:1308`) and `secret: true` (the game itself hides
it until it's earned). The page counts what it hides and says no more. One the player has is always shown. When the text comes from a game's
tables, `games/shared/server/achievements.py` finds the names in it and holds back what it can't judge.

A tick made by hand is the fact `ach/<id>`, and what Steam says is `steam/<id>`. They're apart so that neither overwrites the other. A module can read
`steam/<id>` to suggest story progress, as `games/rdr2/web/sync.tsx` does with `SteamPanel`, but the player has to confirm it. `cli check` fails on a missing
group, a double id or an unknown progress point.

## Maps and checklists

`games/shared/web` has both, and Red Dead Redemption 2 (`games/rdr2/web/view.ts`) shows how to fill them:

- `MapPage` in `map-page.tsx` takes a `MapData`: the ground as SVG paths in the game's own units, places, and layers of markers with a line
  icon and a hue. It brings zooming, filters, ticking off, "Nearest one left", keyboard use and the list. Ticks are the facts
  `map/<layer>/<id>`, so give a marker an id that never changes. `MapView` in `map-view.tsx` is the map alone, also for areas (`heat`).
- `Checklist` in `checklist-view.tsx` takes groups of goals. A goal has what the player entered (`goal/<id>`) and what is `counted` from
  elsewhere, such as ticks on the map.
- `view` leaves out what the player may not see and gives only the number in `hidden`. Draw the ground from data you may use. Never commit
  a game's own map picture, and never load one from another site in the browser: the content policy blocks it.

## The server half

`ServerModule` in `server/trailnet/games.py`:

- `sources`: one `Source` per upstream. `fetch(client, previous)` returns normalized data and `validate` raises if it looks wrong.
  Then the last good copy stays in use and the app shows a warning.
- `build(sources, load)`: turns synced data and `load("name")`, which reads `content/name.yaml` with local overrides, into the JSON files
  for the web half. Has to work with no synced data at all.
- `account(client, id)`: looks up a public account. The core adds caching, one request at a time, and back-off. Raise `AccountError`
  for answers the player should see.
- `assets(sources)`: image names and where to download them. Use neutral ids as names, never titles.
- `reminders(files, player)`: everything with a date that a player may want to hear about, as a list of `Reminder`. The core picks
  what is due and sends it. `player.see(requirement)` follows the same rules as in the web half. A name is sent as it is, so use a
  neutral one, or leave the entry out, when it refuses.

A `progress` file lists points and chapters:

```yaml
points:
  - { id: arrive, title: Light the first lamp, kind: main, chapter: dock, order: 0, requires: [] }
  - { id: ferry, title: Repair the ferry, kind: main, chapter: dock, order: 1, requires: [arrive] }
```

`requires` means all of them, or one of them with `any: true`. The core offers "finish everything before this" from it.

## The web half

`GameModule` in `web/src/core/types.ts`:

- `view(files, { see, facts, revealed })` is **the only place that sees unredacted data**. Leave out or replace whatever `see(requirement)` refuses.
  Pages get its result and nothing else.
- `entities(files, facts)`: things guides can link to and search can find, each with its own requirement.
- `pages`: each one's `capability` also picks its icon (`web/src/core/icons.tsx`), and `about` is its line on the start page.
- `reminders`: the kinds the server half can remind of, each with a switch under Settings. `Marks` is for things the player picks one by one.
- `trackers`, and optionally `Summary` for the game's home and `Setup` for the progress page.

Store a player's facts with `game.set({ key: value })`. They're kept apart per game and synced. Use the theme's CSS variables
from `web/src/styles.css`, and prefix your own classes. [DESIGN.md](DESIGN.md) describes the look and the parts to reuse.

A module that fails to load, sync, build or draw is reported and switched off on its own. The others keep working.

## Guides

One Markdown file per guide, `content/guides/guide-NNN.md`. Use a number: the file name is in the address and must not give anything away.

```yaml
---
id: guide-006
topic: character        # character, team, quest, boss, endgame, beginner, system
title: ...
summary: ...
requires: m1030701      # hides the whole guide. Required for quest and boss, unless spoilerFree: true
safeTitle: A character guide beyond your trail
gameVersion: "4.7"
sources: [{ label: ..., url: ... }]
author: ...
reviewed: 2026-12-22
status: draft           # reviewed once a person has checked it
related: [guide-001]
refs: ["char:1308"]     # lists the guide on that character's page
external: [{ label: ..., url: ... }]
---
```

Hiding parts:

```markdown
## A heading {requires="m1" hint="Shown instead"}      everything up to the next heading of that level

::: spoiler any="m1,m2" hint="Shown instead" important
A block. "important" tells the reader that they're missing something they need.
:::

The boss is [[a name|requires=m1|hint=someone you know]].

![alt text](image){requires="m1"}

{{char:1308}} and [her set](set:117) link to entries and are hidden by the entry's own rule.
```

Only original text, no copying from guide sites. Leave out what no source supports.

## Check it

```sh
cd server && ../.venv/bin/python -m trailnet.cli check
```

It fails on unknown progress points, missing metadata, bad links and data that doesn't build. GitHub runs it on every push.
Put saved responses from the real source in `server/tests/fixtures`, and add the tests to `testpaths` in `server/pyproject.toml`. To run the
game in the browser tests, add its saved data to `SAVED` in `testing/e2e_server.py` and `testing/published.py`.
