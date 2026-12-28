"""Verify the browser-tested FPK and same-run report before reusing a CI gate."""

import argparse
import hashlib
import json
from pathlib import Path
import posixpath
import re
import tarfile


def sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def regular_file(path, max_size=None):
    if path.is_symlink() or not path.is_file():
        raise ValueError(f"Missing regular file: {path}")
    if max_size is not None and path.stat().st_size > max_size:
        raise ValueError(f"Unexpected file size: {path}")
    return path


def package_manifest(package):
    with tarfile.open(package, "r:gz") as archive:
        # Count aliases too: a tar reader may normalize ./manifest, parent
        # segments or backslashes. Only a single canonical regular member is
        # the build tool's contract, not duplicate/linked manifest paths.
        entries = [member for member in archive.getmembers()
                   if posixpath.normpath("/" + member.name.replace("\\", "/")).lstrip("/") == "manifest"]
        if (len(entries) != 1 or entries[0].name != "manifest" or not entries[0].isreg()
                or entries[0].size > 64 * 1024):
            raise ValueError("Invalid FPK manifest member")
        with archive.extractfile(entries[0]) as manifest:
            return manifest.read().decode("utf-8")


def manifest_field(manifest, field):
    key = re.escape(field)
    # Count assignment-like lines even if indented or decorated with comments.
    # A duplicate must not become invisible merely because it is malformed.
    assignments = [line for line in manifest.splitlines() if re.match(rf"^\s*{key}\s*=", line)]
    if len(assignments) != 1:
        raise ValueError(f"Invalid or ambiguous manifest {field}")
    value = re.fullmatch(rf"{key}[ \t]*=[ \t]*([^\s#]+)[ \t]*", assignments[0])
    if not value:
        raise ValueError(f"Invalid or ambiguous manifest {field}")
    return value.group(1)


def verify(package_dir, results_dir, commit, app, version, expected_sha=None):
    """The caller supplies the current workflow SHA and expected package identity.

    The artifacts must come from the current run. The browser report records the
    digest of the candidate *before* the test, not an unrelated source build.
    For release handoff, independently compare the producer job's output digest.
    """
    if not re.fullmatch(r"[0-9a-f]{40}", commit):
        raise ValueError("Invalid expected commit SHA")
    # Reuse is deliberately only for the stable FPK; Next has a distinct
    # manifest upgrade sequence versus its embedded application version.
    if app != "anirss" or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Invalid expected package identity/version")
    if expected_sha is not None and not re.fullmatch(r"[0-9a-f]{64}", expected_sha):
        raise ValueError("Invalid producer SHA256")

    name = f"{app}-{version}.fpk"
    if [path.name for path in package_dir.glob("*.fpk")] != [name]:
        raise ValueError(f"Expected exactly one package: {name}")
    package = regular_file(package_dir / name)
    digest = sha256(package)
    sums = regular_file(package_dir / "SHA256SUMS", 1024).read_text(encoding="utf-8")
    if sums.splitlines() != [f"{digest}  {name}"]:
        raise ValueError("FPK SHA256SUMS does not describe the actual package")
    if expected_sha is not None and expected_sha != digest:
        raise ValueError("FPK differs from producer job output SHA256")
    manifest = package_manifest(package)
    if manifest_field(manifest, "appname") != app or manifest_field(manifest, "version") != version:
        raise ValueError("FPK manifest identity/version mismatch")

    result = json.loads(regular_file(results_dir / "result.json", 64 * 1024).read_text(encoding="utf-8"))
    expected = {
        "suite": "web/test.mjs", "passed": True, "runtime": "fpk", "commit": commit,
        "app": app, "version": version, "packageSha256": digest,
    }
    if not isinstance(result, dict) or result.get("passed") is not True:
        raise ValueError("No successful browser result")
    for field, value in expected.items():
        if result.get(field) != value:
            raise ValueError(f"Browser result {field} mismatch")
    if type(result.get("durationMs")) is not int or result["durationMs"] <= 0:
        raise ValueError("Missing valid browser duration")
    with regular_file(results_dir / "console.log").open(encoding="utf-8", errors="replace") as log:
        if not any("PASS login, session, history, theme" in line for line in log):
            raise ValueError("Missing actual browser PASS marker in console log")
    print(f"Verified {name} browser result at {commit}, SHA256 {digest}, {result['durationMs']}ms")
    return digest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--package-dir", required=True, type=Path)
    parser.add_argument("--results-dir", required=True, type=Path)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--app", default="anirss")
    parser.add_argument("--version", required=True)
    parser.add_argument("--expected-sha")
    args = parser.parse_args()
    verify(args.package_dir, args.results_dir, args.commit, args.app, args.version, args.expected_sha)


if __name__ == "__main__":
    main()
