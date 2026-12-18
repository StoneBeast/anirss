"""Route CI by changed paths. Unknown changes fall back to full coverage."""
import os
from pathlib import Path
import subprocess


def plan(paths, full=False):
    paths = {p for p in paths if not (p.startswith("docs/") or p.endswith(".md"))}
    if not paths and not full:
        return set()
    jobs = set()
    for path in paths:
        if path.startswith("web/") or path == "dev/build-next.py":
            jobs.add("next")
        elif path in ("Dockerfile", ".dockerignore", "docker-compose.yml"):
            jobs.update(("docker", "deploy", "next"))
        elif path.startswith(("cmd/", "config/", "wizard/")) or path == "manifest":
            jobs.update(("package", "deploy", "next"))
        elif path in (
            "app/server/rss.js", "app/server/qb.js", "app/server/meta.js",
            "app/server/extras.js", "app/server/bencode.js",
        ):
            jobs.update(("lint", "test", "next", "quick"))
        elif path.startswith("app/www/") and path.endswith(".css"):
            jobs.update(("lint", "quick"))
        else:
            full = True
    if full:
        return {"lint", "test", "ui", "package", "deploy", "docker", "next"}
    return jobs


if __name__ == "__main__":
    base = os.environ.get("BASE", "")
    full = os.environ.get("FULL") == "true" or not base.strip("0")
    paths = []
    if not full:
        diff = subprocess.run(["git", "diff", "--no-renames", "--name-only", "-z",
                               base, "HEAD"], stdout=subprocess.PIPE)
        full = diff.returncode != 0
        paths = os.fsdecode(diff.stdout).split("\0")[:-1]
    jobs = plan(paths, full)
    if jobs and os.environ.get("MAIN") == "true":
        jobs = plan([], full=True)
    print("Selected jobs:", sorted(jobs) or "documentation only")
    with Path(os.environ["GITHUB_OUTPUT"]).open("a") as output:
        for job in sorted(jobs):
            print(f"{job}=true", file=output)
