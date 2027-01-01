#!/usr/bin/python3
"""Retain the active SvelteKit release and its last known good predecessor."""

import argparse
import fcntl
import json
import os
import re
import shutil
import subprocess
import time
from http.client import HTTPConnection
from pathlib import Path

ROOT = Path("/opt/ow-ci/releases/website-preview")
STATE = Path("/var/lib/ow-website-retention/releases.json")
UNIT = "open-workshop-website-preview.service"
RELEASE = re.compile(r"[1-9][0-9]*-[1-9][0-9]*")
VERSION = "build/client/_app/version.json"
FILES = ("bin/node", "build/index.js", "package.json", VERSION)


def release(path):
    if path.parent != ROOT or not RELEASE.fullmatch(path.name):
        return False
    if not path.is_dir() or path.resolve() != path:
        return False
    if not all(
        (path / f).is_file() and (path / f).resolve() == path / f for f in FILES
    ):
        return False
    return (
        json.loads((path / "package.json").read_text()).get("name")
        == "open-workshop-website"
    )


def running():
    output = subprocess.check_output(
        [
            "systemctl",
            "show",
            UNIT,
            "--property=MainPID,WorkingDirectory,SubState,"
            "NeedDaemonReload,ActiveEnterTimestampMonotonic",
        ],
        text=True,
    )
    props = dict(line.split("=", 1) for line in output.splitlines())
    path = Path(props["WorkingDirectory"])
    pid = int(props["MainPID"])
    started = int(props["ActiveEnterTimestampMonotonic"])
    if (
        props["SubState"] != "running"
        or props["NeedDaemonReload"] != "no"
        or pid <= 0
        or started <= 0
        or not release(path)
        or Path(f"/proc/{pid}/cwd").resolve(strict=True) != path
        or Path(f"/proc/{pid}/exe").resolve(strict=True) != path / "bin/node"
    ):
        raise RuntimeError("Cannot verify the active website release")
    return path, pid, started


def get_json(url):
    conn = HTTPConnection("127.0.0.1", 6661, timeout=5)
    try:
        conn.request("GET", url)
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(f"{url} returned {response.status}")
        return json.load(response)
    finally:
        conn.close()


def rollback_for(current, bootstrap):
    if bootstrap and not RELEASE.fullmatch(bootstrap):
        raise ValueError("Invalid previous release name")
    if not STATE.exists():
        if not bootstrap:
            raise RuntimeError(
                "Set --previous once using the verified rollback release"
            )
        previous = ROOT / bootstrap
    else:
        current_id, previous_id = json.loads(STATE.read_text())
        previous = ROOT / (previous_id if current_id == current.name else current_id)
    if current == previous or not release(previous):
        raise RuntimeError("Missing or invalid rollback release")
    return previous


def candidates(current, previous):
    # A new upload may already be present before the service switches to it.
    cutoff = current.stat().st_ctime_ns
    mounted = {
        Path(line.split()[4])
        for line in Path("/proc/self/mountinfo").read_text().splitlines()
    }
    used = set()
    for proc in Path("/proc").glob("[0-9]*"):
        for target in ("cwd", "exe"):
            try:
                used.add(Path(os.readlink(proc / target)))
            except (FileNotFoundError, ProcessLookupError, PermissionError):
                continue
    for path in sorted(ROOT.iterdir()):
        if path in (current, previous) or not RELEASE.fullmatch(path.name):
            continue
        if path.lstat().st_ctime_ns >= cutoff or not release(path):
            continue
        if any(p == path or path in p.parents for p in mounted | used):
            continue
        yield path


def rotate(apply=False, bootstrap=None):
    before = running()
    current, _, started = before
    if time.monotonic() - started / 1_000_000 < 30:
        print("Waiting for the website to stabilize")
        return
    previous = rollback_for(current, bootstrap)
    targets = list(candidates(current, previous))
    state = json.dumps([current.name, previous.name])
    if apply and not targets and STATE.exists() and STATE.read_text() == state:
        return
    version = json.loads((current / VERSION).read_text())["version"]
    if (
        not version
        or get_json("/healthz").get("status") != "ok"
        or get_json("/_app/version.json").get("version") != version
        or running() != before
    ):
        raise RuntimeError("Live website failed the release check")
    print(f"Active {current.name}, rollback {previous.name}, obsolete {len(targets)}")
    if not apply:
        for path in targets:
            print("Would remove", path.name)
        return
    # Persist the pair first so a retry never shifts the rollback slot twice.
    temp = STATE.with_suffix(".tmp")
    temp.write_text(state)
    temp.replace(STATE)
    for path in targets:
        if running() != before or not release(path) or not release(previous):
            raise RuntimeError("Release changed during cleanup")
        print("Removing", path.name, flush=True)
        shutil.rmtree(path)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="delete obsolete releases")
    parser.add_argument("--previous", help="initial rollback directory name")
    args = parser.parse_args()
    if not shutil.rmtree.avoids_symlink_attacks or ROOT.resolve(strict=True) != ROOT:
        raise RuntimeError("Unsafe release directory")
    lock = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        rotate(args.apply, args.previous)
    finally:
        os.close(lock)
