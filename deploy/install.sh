#!/usr/bin/env bash
# Installs TrailNet on Ubuntu. Safe to run again: it repairs the install and never downgrades it.
#
#   sudo ./install.sh [--port 8420] [--version 1.2.3]
#
# It doesn't touch Tailscale. docs/DEPLOY.md shows the one command that publishes TrailNet on your tailnet.
set -euo pipefail

port="" version="" web="https://github.com" api="https://api.github.com" repo="TheRoben-Dev/trailnet"
while (($#)); do
  case "$1" in
    --port) port="${2:?}"; shift 2 ;;
    --version) version="${2:?}"; shift 2 ;;
    --web) web="${2:?}"; shift 2 ;;
    --api) api="${2:?}"; shift 2 ;;
    --repo) repo="${2:?}"; shift 2 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done
fail() { echo "error: $*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || fail "run this with sudo"
for tool in python3 curl docker systemctl ss; do command -v "$tool" >/dev/null || fail "$tool is missing"; done
docker compose version >/dev/null 2>&1 || fail "the Docker Compose plugin is missing (package docker-compose-plugin or docker-compose-v2)"
docker info >/dev/null 2>&1 || fail "Docker isn't running"
python3 -c 'import sys, tarfile; sys.exit(not (sys.version_info >= (3, 10) and hasattr(tarfile, "data_filter")))' \
  || fail "Python 3.10.12 or newer is needed (Ubuntu 22.04 with updates, or later)"
case "$(uname -m)" in x86_64 | aarch64) ;; *) fail "$(uname -m) is not supported" ;; esac

env_file=/etc/trailnet/trailnet.env
install -d -m 755 /etc/trailnet /etc/trailnet/overrides
if [[ -f $env_file ]]; then
  current=$(sed -n 's/^TRAILNET_PORT=//p' "$env_file")
  [[ -z $port || $port == "$current" ]] || fail "TrailNet is set to port $current. Change TRAILNET_PORT in $env_file and run: docker compose -p trailnet down, then this script"
  port=${current:-8420}
else
  port=${port:-8420}
fi
if ! [[ $port =~ ^[0-9]+$ ]] || ((port < 1 || port > 65535)); then fail "invalid port: $port"; fi

ours=$(docker ps --filter label=com.docker.compose.project=trailnet --filter label=com.docker.compose.service=app --format '{{.Ports}}')
if [[ $ours != *":$port->"* ]] && [[ -n $(ss -Hltn "sport = :$port") ]]; then
  fail "port $port is already in use: $(ss -Hltnp "sport = :$port" | head -1 | sed 's/.*users:/users:/'). Pick another with --port"
fi
if command -v tailscale >/dev/null && grep -Eq "(127\.0\.0\.1|localhost):$port\b" <<<"$(tailscale serve status 2>/dev/null)"; then
  [[ -n $ours ]] || fail "a Tailscale Serve entry already points at port $port. Pick another with --port"
fi

if [[ ! -f $env_file ]]; then
  cat >"$env_file" <<EOF
# TrailNet settings. All of them are described in docs/DEPLOY.md.
TRAILNET_PORT=$port
TRAILNET_REPO=$repo
TRAILNET_WEB=$web
TRAILNET_API=$api
TRAILNET_CHECK_HOURS=6
TRAILNET_UPDATE_WINDOW=00:00-24:00
TRAILNET_SYNC_HOURS=12
TRAILNET_BACKUP_HOUR=4
TRAILNET_BACKUP_KEEP=14
EOF
  chmod 644 "$env_file"
fi

if [[ -x /opt/trailnet/current/trailnetctl ]]; then
  installed=$(basename "$(readlink -f /opt/trailnet/current)")
  echo "TrailNet $installed is installed. Checking it."
  exec /opt/trailnet/current/trailnetctl install --version "$installed" --image unused --bundle /dev/null
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
auth=()
if [[ -s /etc/trailnet/github-token ]]; then
  chmod 600 /etc/trailnet/github-token
  # Passed through a file, so the token never shows up in the process list.
  (umask 077; printf 'header = "Authorization: Bearer %s"\n' "$(tr -d '[:space:]' </etc/trailnet/github-token)" >"$work/auth")
  auth=(--config "$work/auth")
fi
get() { curl -fsSL --retry 3 "${auth[@]}" -H "Accept: $2" -o "$3" "$1"; }

missing="could not find a release of $repo (for a private repo, see docs/DEPLOY.md)"
field() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])' "$work/release.json" "$1"; }
asset() { python3 -c 'import json,sys; print(next(a["url"] for a in json.load(open(sys.argv[1]))["assets"] if a["name"]==sys.argv[2]))' "$work/api.json" "$1"; }
if ((${#auth[@]})); then
  where=$([[ -n $version ]] && echo "tags/v$version" || echo latest)
  get "$api/repos/$repo/releases/$where" application/vnd.github+json "$work/api.json" || fail "$missing"
  get "$(asset release.json)" application/octet-stream "$work/release.json"
  get "$(asset trailnet-host.tar.gz)" application/octet-stream "$work/host.tar.gz"
else # GitHub's API allows few requests without a token, so a public release comes from its download links.
  where=$([[ -n $version ]] && echo "download/v$version" || echo latest/download)
  get "$web/$repo/releases/$where/release.json" application/octet-stream "$work/release.json" || fail "$missing"
  get "$web/$repo/releases/download/v$(field version)/trailnet-host.tar.gz" application/octet-stream "$work/host.tar.gz"
fi
echo "$(field hostSha256)  $work/host.tar.gz" | sha256sum --check --quiet || fail "the download doesn't match its checksum"

mkdir "$work/host"
tar -xzf "$work/host.tar.gz" -C "$work/host" --no-same-owner
python3 "$work/host/trailnetctl" install --version "$(field version)" --image "$(field image)" --bundle "$work/host.tar.gz"
systemctl start --no-block trailnet.service
cat <<EOF

TrailNet is installed. The first data sync is running now.
Publish it on your tailnet with one command, after checking that the path is free (tailscale serve status):

  sudo tailscale serve --bg --https=443 http://127.0.0.1:$port

If 443 is taken, use another HTTPS port, such as --https=8443. Don't use Funnel.
EOF
