#!/usr/bin/env python3
"""End-to-end test of install, update, rollback and recovery on a disposable Ubuntu with systemd.

Needs Docker. Builds the real image and a few altered ones, serves them from a local registry and a stand-in
for the GitHub Releases API, and cuts the power at every step of an update.

    testing/lumen/run.py [--keep]
"""

from __future__ import annotations

import http.server
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
BRIDGE = "172.17.0.1"
REGISTRY, API = f"{BRIDGE}:5000", f"http://{BRIDGE}:5080"
BOX = "trailnet-lumen"
work = Path(tempfile.mkdtemp(prefix="trailnet-e2e-"))
published: dict[str, str] = {}
releases: dict[str, Path] = {}
latest = {"version": ""}
requests: list[str] = []
limited = {"on": True}  # Without a token, nothing may depend on the API.


def sh(*args: str, check: bool = True, **kw) -> str:
    r = subprocess.run(args, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **kw)
    if check and r.returncode:
        raise SystemExit(f"FAILED ({r.returncode}): {' '.join(args)[:200]}\n{r.stdout[-3000:]}")
    return r.stdout


def box(*args: str, check: bool = True, env: dict[str, str] | None = None) -> str:
    flags = [x for k, v in (env or {}).items() for x in ("-e", f"{k}={v}")]
    return sh("docker", "exec", *flags, BOX, *args, check=check)


class Releases(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        parts = self.path.strip("/").split("/")
        if parts[0] == "asset":
            body = (releases[parts[1]] / parts[2]).read_bytes()
        elif "repos" not in parts and "releases" in parts:  # The public download links
            requests.append("web")
            v = latest["version"] if parts[-3:-1] == ["latest", "download"] else parts[-2].removeprefix("v")
            body = (releases[v] / parts[-1]).read_bytes()
        elif "releases" in parts:
            requests.append("api")
            if limited["on"]:
                self.send_response(403)
                self.send_header("x-ratelimit-remaining", "0")
                self.send_header("x-ratelimit-reset", str(int(time.time()) + 1800))
                self.end_headers()
                return
            v = latest["version"] if parts[-1] == "latest" else parts[-1].removeprefix("v")
            assets = [{"name": n, "url": f"{API}/asset/{v}/{n}"} for n in ("release.json", "trailnet-host.tar.gz")]
            body = json.dumps({"tag_name": f"v{v}", "body": f"Notes for {v}", "assets": assets}).encode()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


def make(version: str, patch: str = "", deploy=None) -> None:
    """Publishes a release, optionally with an altered image or altered host files."""
    local = f"127.0.0.1:5000/trailnet:{version}"
    docker = f"FROM trailnet-e2e-base\nUSER 0\n{patch}\nENV TRAILNET_VERSION={version}\nUSER 10001\n"
    sh("docker", "build", "-q", "-t", local, "-", input=docker)
    sh("docker", "push", "-q", local)
    digest = sh("docker", "inspect", "--format", "{{index .RepoDigests 0}}", local).strip().split("@")[1]
    source = work / f"deploy-{version}"
    sh("cp", "-r", str(REPO / "deploy"), str(source))
    if deploy:
        deploy(source)
    out = work / version
    notes = work / f"notes-{version}.md"
    notes.write_text(f"Notes for {version}\n")
    sh(str(source / "make-release.sh"), version, f"{REGISTRY}/trailnet@{digest}", str(out), str(notes))
    releases[version] = out


def api(method: str, path: str, body=None) -> tuple[int, dict]:
    args = ["curl", "-s", "-m", "10", "-X", method, "-H", "X-TrailNet: 1", "-w", "\n%{http_code}", f"http://127.0.0.1:8420{path}"]
    if body is not None:
        args += ["-H", "Content-Type: application/json", "-d", json.dumps(body)]
    text, _, code = box(*args, check=False).rpartition("\n")
    return int(code or 0), json.loads(text) if text.startswith("{") else {}


def version() -> str:
    return api("GET", "/health")[1].get("version", "down")


def wait(what: str, test, seconds: int = 90) -> None:
    end = time.time() + seconds
    while time.time() < end:
        if test():
            return
        time.sleep(1)
    raise SystemExit(f"TIMEOUT waiting for {what}\n{box('journalctl', '-u', 'trailnet', '-n', '60', '--no-pager', check=False)}")


P, D = "a" * 32, "b" * 32
edits: dict[str, int] = {}


def edit(key: str) -> int:
    n = len(edits) + 1
    now = int(time.time() * 1000)
    code, _ = api("POST", f"/api/profiles/{P}/exchange", {
        "now": now, "since": 0, "facts": [{"game": "demo", "key": key, "value": n, "editedAt": now, "device": D}]})
    if code == 200:
        edits[key] = n
    return code


def intact() -> None:
    code, reply = api("POST", f"/api/profiles/{P}/exchange", {"now": int(time.time() * 1000), "since": 0, "facts": []})
    found = {f["key"]: f["value"] for f in reply.get("facts", [])}
    assert code == 200 and found == edits, f"progress differs: {code} {found} != {edits}"


def ctl(*args: str, **kw) -> str:
    return box("/opt/trailnet/current/trailnetctl", *args, **kw)


def power_loss() -> None:
    sh("docker", "kill", BOX)
    sh("docker", "start", BOX)
    wait("Docker after boot", lambda: "Server Version" in box("docker", "info", check=False))


def ok(message: str) -> None:
    print(f"ok  {time.time() - started:5.0f}s  {message}", flush=True)


def build_images() -> None:
    """The server stand-in and the real image, both from this checkout, and a registry to pull from."""
    proxy = ["--build-arg", "HTTPS_PROXY"] if os.environ.get("HTTPS_PROXY") else []
    ca = os.environ.get("SSL_CERT_FILE")
    secret = ["--secret", f"id=ca,src={ca}"] if proxy and ca else []
    builds = [
        subprocess.Popen(["docker", "build", "-q", "--network", "host", *proxy, *extra, "-t", tag, str(path)], stdout=subprocess.DEVNULL)
        for tag, path, extra in (("trailnet-lumen", REPO / "testing/lumen", secret), ("trailnet-e2e-base", REPO, []))
    ]
    if any([b.wait() for b in builds]):
        raise SystemExit("FAILED: docker build")
    if not sh("docker", "ps", "-q", "--filter", "publish=5000").strip():
        sh("docker", "run", "-d", "--rm", "--name", "trailnet-registry", "-p", "5000:5000", "registry:3")


def main() -> None:
    build_images()

    bad_health = "RUN sed -i 's/code = 200$/code = 503/' /app/server/trailnet/app.py"
    migration = (
        "RUN sed -i 's/^SCHEMA = /MIGRATIONS.append(\"ALTER TABLE profiles ADD COLUMN extra TEXT; DELETE FROM facts\")\\nSCHEMA = /' "
        "/app/server/trailnet/db.py"
    )

    def new_host_files(path: Path) -> None:
        tool = path / "trailnetctl"
        tool.write_text(tool.read_text().replace('"""TrailNet host tool', '"""NEW UPDATER. TrailNet host tool', 1))
        compose = path / "compose.yaml"
        compose.write_text(compose.read_text().replace("    restart: unless-stopped\n",
            "    restart: unless-stopped\n    labels: { compose-change: applied }\n"))
        timer = path / "systemd/trailnet.timer"
        timer.write_text(timer.read_text().replace("OnBootSec=30s", "OnBootSec=20s"))
        (path / "systemd/trailnet-extra.timer").write_text(
            "[Unit]\nDescription=x\n[Timer]\nOnCalendar=yearly\nUnit=trailnet.service\n[Install]\nWantedBy=timers.target\n")

    def broken_tool(path: Path) -> None:
        (path / "trailnetctl").write_text("#!/usr/bin/env python3\nraise SystemExit('broken updater')\n")

    make("0.1.0")
    make("0.1.1", deploy=new_host_files)
    make("0.1.2", bad_health)
    make("0.1.3", f"{migration}\n{bad_health}")
    make("0.1.4", deploy=broken_tool)
    make("0.2.0")
    make("0.2.1")
    make("0.3.0", deploy=new_host_files)
    ok("built 8 releases")

    server = http.server.ThreadingHTTPServer((BRIDGE, 5080), Releases)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    sh("docker", "rm", "-f", BOX, check=False)
    sh("docker", "run", "-d", "--name", BOX, "--privileged", "--cgroupns=private", "--tmpfs", "/run", "--tmpfs", "/tmp", "trailnet-lumen")
    wait("systemd", lambda: box("systemctl", "is-system-running", check=False).strip() == "running")
    sh("docker", "cp", str(REPO / "deploy/install.sh"), f"{BOX}:/root/install.sh")
    latest["version"] = "0.1.0"

    install = ["/root/install.sh", "--web", API, "--api", API]
    box("sh", "-c", "python3 -m http.server 8420 --bind 127.0.0.1 >/dev/null 2>&1 & echo $! > /tmp/pid; sleep 1")
    out = box(*install, check=False)
    assert "already in use" in out, out
    box("sh", "-c", "kill $(cat /tmp/pid)")
    ok("install refuses a port that is taken")

    box(*install)
    assert version() == "0.1.0"
    assert "127.0.0.1:8420" in box("ss", "-Hltn"), "not bound to loopback"
    assert box("ss", "-Hltn").count(":8420") == 1
    box(*install)
    assert version() == "0.1.0"
    ok("clean install, and running it again changes nothing")

    assert api("POST", "/api/profiles", {"id": P, "name": "Tester"})[0] == 200
    assert edit("before") == 200
    box("sh", "-c", "echo off > /var/lib/trailnet/control/auto-update")
    wait("first tick", lambda: "inactive" in box("systemctl", "is-active", "trailnet.service", check=False))

    assert "api" not in requests, requests
    box("sh", "-c", "echo secret > /etc/trailnet/github-token")
    ctl("check")
    shown = api("GET", "/api/updates")[1]
    assert "too many requests" in shown["lastError"] and shown["retryAt"] and "api" in requests, shown
    limited["on"] = False
    ctl("check")
    shown = api("GET", "/api/updates")[1]
    assert not shown["lastError"] and not shown["retryAt"] and shown["changelog"] == "Notes for 0.1.0", shown
    ok("installs without GitHub's API, and says when to try again when the API is used up")

    # The button: an empty file that a systemd path unit notices. This update uses the token, and the later ones don't.
    latest["version"] = "0.1.1"
    assert api("POST", "/api/updates/update")[0] == 202
    wait("update from the button", lambda: version() == "0.1.1")
    wait("commit", lambda: ctl("status").count('"updated"') == 1)
    assert "NEW UPDATER" in box("head", "-3", "/opt/trailnet/current/trailnetctl")
    assert "compose-change" in box("docker", "inspect", "trailnet-app-1")
    assert "OnBootSec=20s" in box("cat", "/etc/systemd/system/trailnet.timer")
    assert box("systemctl", "is-enabled", "trailnet-extra.timer").strip() == "enabled"
    wait("a sync by the new version", lambda: json.loads(ctl("status")).get("syncedBy") == "0.1.1", 180)
    wait("the end of that run", lambda: "inactive" in box("systemctl", "is-active", "trailnet.service", check=False))
    intact()
    assert api("GET", "/api/updates")[1]["changelog"] == "Notes for 0.1.1"
    ok("Update now: new image, Compose file, updater and systemd units, a sync for new sources, progress kept")
    box("rm", "/etc/trailnet/github-token")
    limited["on"] = True

    assert edit("after-0.1.1") == 200
    latest["version"] = "0.1.2"
    box("sh", "-c", "echo on > /var/lib/trailnet/control/auto-update;"
        " sed -i 's/CHECK_HOURS=.*/CHECK_HOURS=0/' /etc/trailnet/trailnet.env; echo TRAILNET_HEALTH_TIMEOUT=12 >> /etc/trailnet/trailnet.env")
    box("systemctl", "start", "trailnet.service")
    assert version() == "0.1.1"
    status = json.loads(ctl("status"))
    assert status["history"][0]["result"] == "rolled back" and status["broken"] == ["0.1.2"], status
    intact()
    before = box("journalctl", "-u", "trailnet", "--no-pager").count("updating 0.1.1 to 0.1.2")
    box("systemctl", "start", "trailnet.service")
    after = box("journalctl", "-u", "trailnet", "--no-pager").count("updating 0.1.1 to 0.1.2")
    assert before == after == 1, (before, after)
    code, shown = api("GET", "/api/updates")
    assert shown["lastError"] and shown["history"][0]["to"] == "0.1.2"
    assert api("GET", "/health")[1]["status"] == "degraded"
    ok("automatic update to an unhealthy release rolls back, is reported, and isn't retried")

    latest["version"] = "0.1.3"
    box("systemctl", "start", "trailnet.service")
    assert version() == "0.1.1"
    intact()
    ok("a release that migrated the database and deleted progress is rolled back with the data")

    latest["version"] = "0.1.4"
    box("systemctl", "start", "trailnet.service")
    assert version() == "0.1.1" and "NEW UPDATER" in box("head", "-3", "/opt/trailnet/current/trailnetctl")
    intact()
    ok("a release with a broken updater is rolled back")

    box("sh", "-c", "echo off > /var/lib/trailnet/control/auto-update; sed -i 's/HEALTH_TIMEOUT=12/HEALTH_TIMEOUT=60/' /etc/trailnet/trailnet.env")
    installed = "0.1.1"
    targets = {"committed": "0.2.0", "healthy": "0.2.1"}
    latest["version"] = "0.2.0"
    for point in ("downloaded", "backed-up", "migrated", "activated", "committed", "healthy"):
        target = targets.get(point, latest["version"])
        latest["version"] = target
        ctl("update", check=False, env={"TRAILNET_TEST_CRASH": point})
        if point not in ("downloaded", "committed"):
            assert edit(f"during-{point}") != 200, "a write was accepted in the middle of an update"
        power_loss()
        box("systemctl", "start", "trailnet.service")
        if point == "committed":
            installed = target
        wait(f"{installed} after a crash at {point}", lambda: version() == installed, 30)  # noqa: B023
        intact()
        assert edit(f"after-{point}") == 200
        ok(f"power loss after '{point}': runs {installed}, progress kept, edits accepted again")
        # Forget the interruption, so each step is tested on its own.
        box("sh", "-c", "rm -f /var/lib/trailnet/updater/journal.json; python3 - <<'X'\n"
            "import json;p='/var/lib/trailnet/updater/state.json';s=json.load(open(p));s['broken']=[];json.dump(s,open(p,'w'))\nX")

    # In a real power cut nothing runs after the crash. Here the update restarts the timer, which could start a run
    # before the machine stops. That would be a second interruption, and then the release is rightly not tried again.
    # /run is empty after a boot, so this lasts exactly until the power is back.
    box("sh", "-c", "mkdir -p /run/systemd/system/trailnet.service.d && printf '[Unit]\\nConditionPathExists=/run/never\\n'"
        " > /run/systemd/system/trailnet.service.d/hold.conf && systemctl daemon-reload")
    latest["version"] = "0.3.0"
    ctl("update", check=False, env={"TRAILNET_TEST_CRASH": "activated"})
    box("sh", "-c", "echo on > /var/lib/trailnet/control/auto-update")
    power_loss()
    wait("the boot timer to recover and update",
         lambda: version() == "0.3.0" and "compose-change" in box("docker", "inspect", "trailnet-app-1", check=False), 200)
    wait("commit", lambda: not json.loads(ctl("status"))["journal"])
    intact()
    ok("after a power loss the boot timer recovers and completes the update by itself")

    sh("docker", "network", "disconnect", "bridge", BOX)
    out = ctl("check")
    assert "check failed" in out and version() == "0.3.0", out
    out = ctl("sync", check=False)
    assert "hsr/news failed" in out and "had problems" in out, out
    sh("docker", "network", "connect", "bridge", BOX)
    ok("no network: keeps running, and says so when checking and syncing")

    saved = ctl("backup").strip().splitlines()[-1]
    keep = dict(edits)
    assert edit("later") == 200
    ctl("restore", saved)
    edits.clear()
    edits.update(keep)
    intact()
    assert "daily-" in box("ls", "/var/lib/trailnet/backups") or box("date", "+%H").strip() < "04"
    ok("manual backup and restore")

    assert api("POST", "/api/accounts/start", {"id": P, "pin": "2580"})[0] == 200
    assert edit("signed-out") == 401
    lost = ctl("reset-pin", "tester")
    found = re.search(r"PIN for Tester is (\d{6})\.", lost)
    assert found, lost
    assert api("POST", "/api/session", {"name": "Tester", "pin": "2580"})[0] == 403
    assert api("POST", "/api/session", {"name": "Tester", "pin": found[1]})[0] == 200
    ok("accounts close the profiles, and a lost admin PIN is replaced on the server")

    ids = set(box("sh", "-c", "docker image ls -q --no-trunc | sort -u").split())
    assert len(ids) <= 2, f"old images were left behind: {ids}"
    assert box("systemctl", "--failed", "--no-legend").strip() == ""
    ok("old images are gone and no unit has failed")


started = time.time()
try:
    main()
    print("all passed")
finally:
    if "--keep" not in sys.argv:
        sh("docker", "rm", "-fv", BOX, check=False)
