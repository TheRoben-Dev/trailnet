#!/usr/bin/env bash
# Builds the files attached to a GitHub Release: release.json and trailnet-host.tar.gz. The notes go into release.json,
# where servers read them.
#   deploy/make-release.sh VERSION IMAGE@sha256:DIGEST OUTPUT_DIR [NOTES_FILE]
set -euo pipefail
version=${1:?} image=${2:?} notes=
if [[ -n ${4:-} ]]; then notes=$(<"$4"); fi
mkdir -p "${3:?}"
out=$(cd "$3" && pwd)
cd "$(dirname "$0")"
tar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 -cf - trailnetctl compose.yaml systemd | gzip -n >"$out/trailnet-host.tar.gz"
python3 - "$version" "$image" "$out" "$notes" <<'PY'
import hashlib, json, pathlib, sys
version, image, out, notes = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3]), sys.argv[4]
digest = hashlib.sha256((out / "trailnet-host.tar.gz").read_bytes()).hexdigest()
release = {"version": version, "image": image, "hostSha256": digest, "notes": notes}
(out / "release.json").write_text(json.dumps(release, indent=2) + "\n")
PY
