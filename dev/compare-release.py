#!/usr/bin/env python3
"""Compare trusted local Next FPK against a local legacy Git revision, without checking out files."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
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
    args = parser.parse_args()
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
        subprocess.run(["node", str(ROOT / "dev/compare-release.js"), str(root)], cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
