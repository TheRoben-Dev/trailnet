# TrailNet

A self-hosted game companion you install as an app. It covers Honkai: Star Rail, Zenless Zone Zero and Red Dead Redemption 2,
and is built so other games can be added without changing the core.

- **Build check:** import your public showcase by UID and see what holds each character back, with the math shown.
  Set speed targets, and see how your relics and drive discs improve.
- **Farm next:** where farming would help your characters most.
- **Upgrades:** what a character still needs for the level and traces you want, and the Trailblaze Power or Battery Charge it takes.
- **Teams:** who to bring from the characters you own, for the endgame modes, bosses and caverns, or for weaknesses you
  choose.
- **Pull calculator:** exact odds for a character, a light cone, or both.
- **Pull planner:** what you can afford across several banners, with dates from the game's own notices.
- **Map, checklist and wildlife:** for Red Dead Redemption 2, everything to find and everything that counts for 100%, with progress read from
  Steam or a PC save.
- **Reminders:** a daily notification about events that end, endgame resets and warps you marked.
- **Guides and progress:** written guides that hide what you haven't reached yet, on every device and offline.

It runs on your own server, is reachable only inside your tailnet, and keeps its data and itself up to date.

> TrailNet is not affiliated with HoYoverse or Rockstar Games. It never asks for a game login, cookies or a warp history link, and it
> never suggests spending money.

## Install on a server

Needs Ubuntu or Debian with systemd, Docker with Compose v2, Python 3.12 or newer and Tailscale.

```sh
curl -fsSLO https://github.com/TheRoben-Dev/trailnet/releases/latest/download/install.sh
less install.sh
sudo bash install.sh
```

The script ends with the Tailscale command to run. Everything else is in [docs/DEPLOY.md](docs/DEPLOY.md).

## Run it from a clone

Needs Python 3.12 or newer and Node 22 or newer.

```sh
python3 -m venv .venv && .venv/bin/pip install -r server/requirements.lock
(cd web && npm ci && npm run build)
cd server
../.venv/bin/python -m trailnet.cli migrate
../.venv/bin/python -m trailnet.cli sync      # a few minutes the first time, then only what changed
../.venv/bin/python -m trailnet.cli serve     # http://127.0.0.1:8420
```

State lives in `.state/`. For live reload, keep the server running and start `npm run dev` in `web/`.

## Check a change

| What | Command |
|---|---|
| Web types, lint, unit tests | `cd web && npm run typecheck && npm run lint && npm test` |
| Server lint, types, tests | `pip install -e 'server[dev]'`, then `cd server && ruff check . ../games && mypy && pytest` |
| Modules, content, spoiler tags | `cd server && python -m trailnet.cli check` |
| Browser tests, including spoiler leaks | `cd web && npm run e2e` |
| Install, update, rollback, power loss (Docker) | `python3 testing/lumen/run.py` |

GitHub runs all of it on every push.

## Read more

- [DEPLOY.md](docs/DEPLOY.md): install, backup, restore, rollback, Tailscale, private repositories, releases
- [SCORING.md](docs/SCORING.md): how the build check and Farm next count
- [UPGRADES.md](docs/UPGRADES.md): what the upgrade planner counts, and what it estimates
- [SYNC.md](docs/SYNC.md): devices, conflicts, offline use, and what hiding spoilers does and doesn't promise
- [DESIGN.md](docs/DESIGN.md): how the interface looks, and how to build new parts that fit
- [ADDING_A_GAME.md](docs/ADDING_A_GAME.md): game modules, guides and spoiler tags
- [DATA_SOURCES.md](docs/DATA_SOURCES.md): every source, its license and its gaps
- [PLAN.md](docs/PLAN.md): how it's built and why
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
