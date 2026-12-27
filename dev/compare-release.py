#!/usr/bin/env python3
"""Compare trusted local Next FPK against a local legacy Git revision, without checking out files."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import shutil
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def unpack(package, target):
    with tarfile.open(package) as outer:
        manifest = outer.extractfile("manifest").read().decode("utf8")
        payload = outer.extractfile("app.tgz").read()
    with tarfile.open(fileobj=io.BytesIO(payload)) as inner:
        inner.extractall(target, filter="data")
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("next_fpk", type=Path)
    parser.add_argument("--legacy-ref", default="v1.16.2")
    parser.add_argument("--mode", choices=("contract", "performance", "idle", "burst", "latency", "rollback", "all"), default="all")
    parser.add_argument("--soak-seconds", type=int, default=120)
    parser.add_argument("--idle-seconds", type=int, default=30)
    parser.add_argument("--idle-samples", type=int, default=3)
    parser.add_argument("--runner-output", type=Path, help="Export trusted unpacked packages and tests to a new tar.gz for an isolated POSIX machine")
    args = parser.parse_args()
    if min(args.soak_seconds, args.idle_seconds, args.idle_samples) < 1:
        parser.error("sampling durations and counts must be positive")
    candidate = args.next_fpk.resolve(strict=True)
    commit = subprocess.check_output(
        ["git", "rev-parse", "--verify", args.legacy_ref + "^{commit}"], cwd=ROOT, text=True
    ).strip()
    timestamp = subprocess.check_output(["git", "show", "-s", "--format=%ct", commit], cwd=ROOT, text=True).strip()
    with tempfile.TemporaryDirectory(prefix="anirss-compare-") as directory:
        root = Path(directory)
        src = root / "source"
        src.mkdir()
        archive = subprocess.check_output(["git", "archive", "--format=tar", commit], cwd=ROOT)
        with tarfile.open(fileobj=io.BytesIO(archive)) as files:
            files.extractall(src, filter="data")
        legacy = root / "legacy.fpk"
        subprocess.run([sys.executable, "-X", "utf8", str(src / "dev/build-fpk.py"),
                        "--root", str(src), "-o", str(legacy)], cwd=src, check=True,
                       env={**os.environ, "SOURCE_DATE_EPOCH": timestamp})
        for label, package in (("legacy", legacy), ("next", candidate)):
            target = root / label
            target.mkdir()
            manifest = unpack(package, target)
            identity = "anirss-next" if label == "next" else "anirss"
            fields = dict(line.split("=", 1) for line in manifest.splitlines() if "=" in line)
            assert next(v.strip() for k, v in fields.items() if k.strip() == "appname") == identity
            print(json.dumps({"package": label, "bytes": package.stat().st_size,
                              "sha256": hashlib.sha256(package.read_bytes()).hexdigest(),
                              "commit": commit if label == "legacy" else None}), flush=True)
        if args.runner_output:
            for file in ("compare-release.js", "compare-gateway.js", "auth-helper.js"):
                shutil.copyfile(ROOT / "dev" / file, root / file)
            routes = subprocess.check_output(["node", "-e",
                "require('./dev/openapi').openapi().then(d => process.stdout.write(JSON.stringify(d)))"],
                cwd=ROOT)
            (root / "openapi.json").write_bytes(routes)
            with tarfile.open(args.runner_output.resolve(), "x:gz") as runner:
                for name in ("legacy", "next", "compare-release.js", "compare-gateway.js", "auth-helper.js", "openapi.json"):
                    runner.add(root / name, arcname=name)
        elif args.mode == "rollback":
            legacy_entry = root / "legacy/server/index.js"
            next_entry = root / "next/server/index.js"
            next_version = subprocess.check_output(["node", "-e",
                "process.stdout.write(require(process.argv[1]).APP_VERSION)",
                str(next_entry.parent / "util.js")], text=True).strip()
            subprocess.run(["node", "test-upgrade.mjs", str(legacy_entry), str(next_entry),
                            next_version, "--rollback"], cwd=ROOT / "web", check=True)
        else:
            subprocess.run(["node", str(ROOT / "dev/compare-release.js"), str(root),
                            args.mode, str(args.soak_seconds), str(args.idle_seconds), str(args.idle_samples)], cwd=ROOT, check=True)
            if os.name == "posix" and args.mode in ("contract", "all"):
                subprocess.run(["node", str(ROOT / "dev/compare-gateway.js"), str(root)], cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
