# Plan

## Shape

```
web/        core: shell, search, profiles, progress, guides, redaction, updates (Preact, TypeScript)
server/     core: web app, account proxy, sync runner, publisher, guide compiler (Python)
games/hsr/  the HSR module: game.json, web/, server/, content/
testing/    the invented test game, and the disposable server
deploy/     Compose file, trailnetctl (installer and updater), systemd units
```

**Frontend: Preact with Vite.** The app is mostly lists and forms over JSON, so a 10 kB runtime with the React model
keeps the offline bundle small. TypeScript checks the JSX, which matters because redaction relies on types that can't
hold hidden text. No router or state library is needed.

**One image, two roles.** The app runs all the time. The sync is the same image, started by the host. The app can only
read synced data, and the sync can't see profiles.

**One host tool.** `trailnetctl tick` runs from one systemd timer and does what is due: recovery, requests, backup,
sync, update. One lock covers all of it, so these can't collide.

## Decisions

- Files that sources produce are kept as last good copies. Publishing merges them with repo content and local overrides
  into files addressed by their hash. A failed source never empties the app.
- Redaction happens once, in the core, before any component renders. Game pages receive a redacted view and never the
  raw files.
- Progress is a set of facts such as `q/m1000101 = true`. Each syncs on its own and the latest edit wins.
- An account is a profile with a PIN. Each address in `server/trailnet/app.py` says who may ask, and the check runs before its
  handler, so a new one can't be left open by accident. See [DEPLOY.md](DEPLOY.md#accounts).
- During an update the server refuses writes, and devices keep them queued. That is why a rollback can restore the
  database without losing an edit.
- Reminders are found and sent by the app's own process, because it runs all the time and the sync can't see profiles. The
  server decides what a player may read in them, since the device may not have opened the app since the last sync.

## Order

1. App shell, install, update, rollback. 2. Module boundary and one character. 3. Profiles, progress, guides,
redaction. 4. Full roster, build check, farm next. 5. Pull calculator. 6. Polish and verification.
