"""Route CI by changed paths. Unknown changes fall back to full coverage."""
import os
from pathlib import Path
import re
import subprocess


OUTPUTS = ("lint", "test", "deploy", "ui", "quick", "package", "docker", "next")


def plan(paths, full=False):
    paths = {p for p in paths if not (p.startswith("docs/") or p.endswith(".md"))}
    if not paths and not full:
        return set()
    jobs = set()
    for path in paths:
        if path.startswith("web/src/shared/"):
            jobs.update(("lint", "next", "package", "deploy", "docker"))
        elif path.startswith("web/") or path == "dev/build-next.py":
            jobs.update(("next", "package", "deploy", "docker"))
        elif path in ("Dockerfile", ".dockerignore", "docker-compose.yml"):
            jobs.update(("docker", "deploy", "next", "package"))
        elif path.startswith(("cmd/", "config/", "wizard/")) or path == "manifest":
            jobs.update(("package", "deploy", "next"))
        elif path in (
            "app/server/rss.js", "app/server/qb.js", "app/server/meta.js",
            "app/server/extras.js", "app/server/bencode.js",
        ):
            jobs.update(("lint", "test", "next", "quick"))
        elif path.startswith("app/www/") and path.endswith(".css"):
            jobs.update(("lint", "quick", "next", "package", "deploy", "docker"))
        else:
            full = True
    if full:
        return {"lint", "test", "ui", "package", "deploy", "docker", "next"}
    return jobs


def select_jobs(base, full=False, main=False):
    # GitHub supplies a full SHA-1 OID. A missing/invalid base or failed diff
    # must never select less coverage, and "--" ends revision arguments.
    full = full or not re.fullmatch(r"[0-9a-f]{40}", base) or not base.strip("0")
    paths = []
    if not full:
        diff = subprocess.run(["git", "diff", "--no-renames", "--name-only", "-z",
                               base, "HEAD", "--"], stdout=subprocess.PIPE)
        full = diff.returncode != 0
        paths = os.fsdecode(diff.stdout).split("\0")[:-1]
    jobs = plan(paths, full)
    return plan([], full=True) if jobs and main else jobs


if __name__ == "__main__":
    jobs = select_jobs(os.environ.get("BASE", ""),
                       full=os.environ.get("FULL") == "true",
                       main=os.environ.get("MAIN") == "true")
    print("Selected jobs:", sorted(jobs) or "documentation only")
    with Path(os.environ["GITHUB_OUTPUT"]).open("a") as output:
        for job in OUTPUTS:
            print(f"{job}={str(job in jobs).lower()}", file=output)
