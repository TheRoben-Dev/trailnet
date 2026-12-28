# Deploying TrailNet

## Install

```sh
curl -fsSLO https://github.com/TheRoben-Dev/trailnet/releases/latest/download/install.sh
sudo bash install.sh              # or: --port 8431, --version 1.2.3
```

It checks requirements, refuses a port that is already in use, and starts the stack on `127.0.0.1` only. Running it
again is safe: it checks the installation and changes nothing that's right.

| Path | Contents |
|---|---|
| `/etc/trailnet/trailnet.env` | Your settings. Updates never change it |
| `/etc/trailnet/overrides/` | Optional local content, see below |
| `/etc/trailnet/github-token` | Only for a private repository |
| `/var/lib/trailnet/db/` | Profiles and progress (SQLite) |
| `/var/lib/trailnet/data/` | Synced game data. Can always be downloaded again |
| `/var/lib/trailnet/backups/` | Backups |
| `/opt/trailnet/` | Releases. `current` points at the running one |

One systemd timer, `trailnet.timer`, runs `trailnetctl tick` every ten minutes. It does whatever is due: finish or undo an
interrupted update, act on the Updates page, back up, sync data, update. A lock keeps these from overlapping.

## Tailscale Serve

Until you turn on accounts, **your tailnet is the boundary: anyone who can reach the address can read and change every
profile.** See [Accounts](#accounts). Tailscale access rules can limit who reaches it at all.

```sh
sudo tailscale serve status       # see what is already published
sudo tailscale serve --bg --https=443 http://127.0.0.1:8420
```

If 443 is taken, use another port, such as `--https=8443`. The app needs its own origin, so don't mount it under a path.
Never use `tailscale funnel`, because that puts it on the public internet. HTTPS certificates have to be on for the tailnet
(admin console, DNS page). Browsers only install an app and allow offline use over HTTPS.

Open `https://<server>.<tailnet>.ts.net` and install it: on Android and desktop Chrome or Edge from the address bar or
menu, on iPhone with Share, then Add to Home Screen.

## Accounts

Open Settings, Accounts, and choose a PIN to make your profile the admin. Do it soon after installing: until there is an admin,
anyone on the tailnet could take that place. From then on:

- Everyone signs in with a name and a PIN of 4 to 12 digits, once per device. A device that isn't used for 180 days has to sign in again.
- The server hands out and changes only the profile that's signed in. The admin's session doesn't open other profiles either.
- Profiles that already existed keep their progress, and stay locked until the admin gives each one a PIN.
- Only an admin creates, renames and deletes accounts, sets new PINs, names other admins, installs updates and saves service keys. There is always at least one.
- Game data, such as character lists and images, can still be read without signing in. Nothing personal is in it.

After five wrong PINs for a name, the next try has to wait 30 seconds, and that doubles up to an hour. Devices that are signed in don't notice.

If the admin's PIN is lost, this gives the account a new one, signs its devices out and ends any wait:

```sh
sudo /opt/trailnet/current/trailnetctl reset-pin "Name"
```

What it doesn't promise: whoever runs the server can read the database and its backups, where progress isn't encrypted and a short PIN
can be worked out from its hash. An admin can also set someone's PIN and sign in as them, but that person notices, because their own
PIN stops working. Restoring a backup from before accounts opens every profile again until you make an admin.

## Reminders

Notifications work over the tailnet address as it is. Only two connections leave the tailnet:

- The server posts each notification to the push service of the device's browser: `fcm.googleapis.com` (Chrome, Edge, Android),
  `*.push.apple.com` (Safari, iPhone, iPad), `*.push.services.mozilla.com` (Firefox) or `*.notify.windows.com`. It has to be
  able to reach those over HTTPS, and it never posts anywhere else.
- The push service delivers it, so it arrives even when Tailscale is off on the phone. Opening it then shows the copy of the
  app saved on the device.

A push service can see your server's IP address, which device a message is for, when it's sent and how large it is. It also
sees the address of the TrailNet repository, because Apple requires a contact. The text is encrypted for the device
(RFC 8291). Nothing is sent for a device until someone switches reminders on there.

On iPhone and iPad, TrailNet has to be on the Home Screen first. The server's key is in the profile database, so a restored
backup keeps every device signed up. A server set up from nothing makes a new key, and each device signs up again by
itself the next time the app is opened on it.

## Settings

Edit `/etc/trailnet/trailnet.env`. Changes apply at the next tick. A new port also needs
`sudo /opt/trailnet/current/trailnetctl install --version "$(basename "$(readlink -f /opt/trailnet/current)")" --image unused --bundle /dev/null`
and a new `tailscale serve` command.

| Setting | Default | Meaning |
|---|---|---|
| `TRAILNET_PORT` | 8420 | Port on 127.0.0.1 |
| `TRAILNET_CHECK_HOURS` | 6 | How often to look for a release. After a failed check it tries again within minutes, or when GitHub says it may |
| `TRAILNET_UPDATE_WINDOW` | 00:00-24:00 | When automatic updates may start, in server time |
| `TRAILNET_SYNC_HOURS` | 12 | How often to sync game data. It also syncs soon after midnight UTC, when item shops change, within minutes of an update, and an hour after a sync with problems |
| `TRAILNET_BACKUP_HOUR` | 4 | Hour of the daily backup |
| `TRAILNET_BACKUP_KEEP` | 14 | How many backups of each kind to keep |
| `TRAILNET_HEALTH_TIMEOUT` | 120 | Seconds a new version gets to become healthy |
| `TRAILNET_REPO` | TheRoben-Dev/trailnet | Where releases come from |

Automatic updates are switched on and off in the app, under Settings, Updates.

## Updates

1. Check the latest GitHub Release and verify the checksum of its host files. This uses the release's public download links and not
   GitHub's API, which allows a whole network only 60 requests an hour without a token. With a token it uses the API.
2. Pull the image by digest. Until here nothing has changed.
3. Pause writes. The app keeps edits on the device and sends them later. Back up the database.
4. Migrate, switch the image, Compose file, updater and systemd units, and start.
5. Wait for `/health` to report the new version.
6. Healthy: resume writes and remove old images. Not healthy: put the previous version and the backup back.

A version that failed is not tried again on its own. The next release is, and so is the same one if you press Update now.
Every step is written to a journal first, so after a power cut the next boot finishes or undoes it.

```sh
sudo /opt/trailnet/current/trailnetctl status
sudo /opt/trailnet/current/trailnetctl update        # now, also outside the window
journalctl -u trailnet.service -n 100
```

## Backups

Made daily and before every update, with SQLite's online backup, while the app runs. Each is a directory with the
database and a copy of `/etc/trailnet` without the token.

```sh
sudo /opt/trailnet/current/trailnetctl backup
sudo ls /var/lib/trailnet/backups
sudo /opt/trailnet/current/trailnetctl restore /var/lib/trailnet/backups/daily-...
```

Restoring makes a safety backup first. Devices that hold newer edits send them again when they connect. The backups are on the same
disk as the app, so copy that directory elsewhere too. The app can also export one profile as JSON.

## Roll back by hand

Turn automatic updates off in the app first, or the server moves forward again. Then remove the program, keep the
data, and install the version you want:

```sh
sudo docker compose -p trailnet down
sudo rm /opt/trailnet/current
sudo bash install.sh --version 1.2.2
```

If the newer version had changed the database, the older one refuses to start on it. Restore the backup made before that
update (`update-...`) with the command above.

## Local content

Files under `/etc/trailnet/overrides/<game>/` are laid over the ones in `games/<game>/content/`, and the app labels what came
from them. An invalid file is ignored and reported. They are read at the next sync, or right away with
`trailnetctl sync`. For example, a banner that the game's notices don't have yet:

```yaml
# /etc/trailnet/overrides/hsr/banners.yaml   A list replaces the whole list
- id: my-banner
  type: character
  characters: ["1308"]
  from: 2027-02-01T03:00:00Z
  to: 2027-02-22T10:59:00Z
  source: { label: "In-game notice" }
  checked: 2027-02-01
```

Guides go in `overrides/hsr/guides/*.md`.

## A private repository

While the repository is public, no credentials are needed. If you make it private, the server needs two read-only ones:

1. **Releases:** a fine-grained token for this repository only, with *Contents: read*.
   Save it with `sudo install -m 600 /dev/stdin /etc/trailnet/github-token`, paste, Enter, Ctrl+D.
2. **Image:** GitHub's registry accepts only classic tokens. Make one with only `read:packages`, then
   `sudo docker login ghcr.io -u <user>` and paste it. Docker keeps it in `/root/.docker/config.json`.

Neither goes into the containers, backups or logs. The install command also changes, because the script can't be
downloaded anonymously: copy `deploy/install.sh` to the server and run it after saving the tokens.

## Making a release

1. Add a `## 1.2.3 (date)` section to CHANGELOG.md on `main`.
2. `git tag v1.2.3 && git push origin v1.2.3`

GitHub runs every check, builds images for amd64 and arm64, and publishes the release only if all of it passes. Servers
pick it up within their check interval. After the very first release, look at the package's settings on GitHub: it has to be public
for a server without tokens.

Patch and minor dependency updates merge by themselves when every check passes. The next night they become a patch
release, unless `main` also holds other unreleased work. Major updates wait for you as open pull requests.

## Health

`curl -s http://127.0.0.1:8420/health` answers 200 while the app can serve and save, with the version, stale sources and
the last update or sync error. Stale game data is a warning and never makes the app unhealthy, because an update can't fix that.

## Remove

```sh
sudo systemctl disable --now trailnet.timer trailnet.path
sudo docker compose -p trailnet down
sudo rm -r /etc/systemd/system/trailnet.* /opt/trailnet
sudo tailscale serve --https=443 off
# Your profiles, backups and settings, if you want them gone as well:
sudo rm -r /var/lib/trailnet /etc/trailnet
```
