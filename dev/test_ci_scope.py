import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

from ci_scope import OUTPUTS, plan, select_jobs


ROOT = Path(__file__).resolve().parents[1]


class ScopeTests(unittest.TestCase):
    def test_docs(self):
        self.assertFalse(plan(["docs/img.png", "README.md"]))

    def test_next(self):
        self.assertEqual(plan(["web/src/App.vue", "docs/test.md"]), {"next", "package", "deploy", "docker"})
        self.assertEqual(plan(["dev/build-next.py"]), {"next", "package", "deploy", "docker"})
        self.assertEqual(plan(["web/src/shared/style.css"]), {"lint", "quick", "next", "package", "deploy", "docker"})
        self.assertEqual(plan(["web/src/shared/ui.mjs"]), {"lint", "next", "package", "deploy", "docker"})

    def test_backend(self):
        self.assertEqual(plan(["app/server/rss.js"]), {"lint", "test", "next", "quick"})

    def test_combined(self):
        self.assertEqual(plan(["Dockerfile"]), {"docker", "deploy", "next", "package"})
        self.assertEqual(plan(["Dockerfile", "manifest"]), {"deploy", "next", "docker", "package"})

    def test_fallback(self):
        for path in ["app/server/auth.js", "app/www/app.js", "unknown", ".github/workflows/ci.yml"]:
            self.assertEqual(plan([path, "web/index.html"]), plan([], full=True))


    def test_css(self):
        self.assertEqual(plan(["web/src/shared/style-classic.css"]), {"lint", "quick", "next", "package", "deploy", "docker"})
        self.assertEqual(plan(["app/www/style.css"]), plan([], full=True))

    def test_invalid_base_uses_full(self):
        with patch("ci_scope.subprocess.run") as git:
            for base in ("", "0" * 40, "--stat", "HEAD", "abc123", "z" * 40):
                with self.subTest(base=base):
                    self.assertEqual(select_jobs(base), plan([], full=True))
            self.assertEqual(select_jobs("a" * 40, full=True), plan([], full=True))
            git.assert_not_called()

    @patch.dict(os.environ, GIT_DIR="inherited.git", GIT_WORK_TREE="outer",
                GIT_INDEX_FILE="outer.index")
    def test_actual_git_routing_and_complete_outputs(self):
        # A real isolated Git repository, including a changed filename with spaces.
        with tempfile.TemporaryDirectory(prefix="anirss-ci-scope-") as temp:
            repo = Path(temp)
            # A hook may export the parent worktree, index and object directory.
            # Keep both the fixture commits and ci_scope.py's diff in this repo.
            isolated = {k: v for k, v in os.environ.items() if not k.upper().startswith("GIT_")}
            isolated.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL=os.devnull)

            def git(*args):
                return subprocess.check_output(["git", "-c", "user.name=CI test",
                                                "-c", "user.email=ci@example.invalid",
                                                "-c", "commit.gpgsign=false", *args],
                                               cwd=repo, env=isolated, stderr=subprocess.PIPE).decode().strip()

            def commit(path, text):
                file = repo / path
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(text, encoding="utf-8")
                git("add", "--", path)
                git("commit", "-qm", "fixture")
                return git("rev-parse", "HEAD")

            def check(base, expected, main=False, full=False):
                output = repo / "github-output"
                output.write_text("", encoding="utf-8")
                env = dict(isolated, BASE=base, MAIN=str(main).lower(),
                           FULL=str(full).lower(), GITHUB_OUTPUT=str(output))
                subprocess.run([sys.executable, str(ROOT / "dev/ci_scope.py")],
                               cwd=repo, env=env, check=True, capture_output=True)
                actual = dict(line.split("=", 1) for line in output.read_text().splitlines())
                self.assertEqual(actual, {key: str(key in expected).lower() for key in OUTPUTS})

            git("init", "-q")
            self.assertTrue((repo / ".git").is_dir())
            self.assertFalse((repo / "inherited.git").exists())
            base = commit("README.md", "initial")
            docs = commit("docs/test file.md", "docs only")
            check(base, set())
            check(base, set(), main=True)
            css = commit("web/src/shared/style.css", "a {}")
            check(docs, {"lint", "quick", "next", "package", "deploy", "docker"})
            check(docs, plan([], full=True), main=True)
            next_commit = commit("web/src/App.vue", "app")
            check(css, {"next", "package", "deploy", "docker"})
            commit("unknown.txt", "unknown change")
            check(next_commit, plan([], full=True))
            check("f" * 40, plan([], full=True))  # nonexistent base
            check(base, plan([], full=True), full=True)
            self.assertFalse((repo / "outer.index").exists())


class WorkflowTests(unittest.TestCase):
    def test_scope_guards_preserve_all_check_contexts(self):
        # Keep this dependency-free: test_ci_scope.py runs before any setup/install.
        # Match only the fixed workflow indentation, not arbitrary YAML.
        text = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        jobs = dict(re.findall(r"(?ms)^  ([a-z]+):\n(.*?)(?=^  [a-z]+:\n|\Z)",
                               text.split("jobs:\n", 1)[1]))
        self.assertEqual(set(jobs), set(OUTPUTS) - {"quick"} | {"scope"})
        self.assertIn("node: ['20', '24']", jobs["test"])
        self.assertIn("name: 测试（Node ${{ matrix.node }}）", jobs["test"])
        self.assertEqual(jobs["test"].count("uses: actions/setup-node@v4"), 1)
        self.assertEqual(jobs["test"].count("&& matrix.node == '24'"), 4)
        for key, job in jobs.items():
            if key == "scope":
                continue
            with self.subTest(job=key):
                needs = "[scope, package]" if key == "docker" else "scope"
                self.assertIn(f"    needs: {needs}\n", job)
                self.assertIn("    if: always()\n", job)
                flags = [f"needs.scope.outputs.{name}" for name in
                         (["ui", "quick"] if key == "ui" else [key])]
                invalid = " || ".join(f"({flag} != 'true' && {flag} != 'false')"
                                      for flag in flags)
                unselected = " && ".join(f"{flag} == 'false'" for flag in flags)
                selected = " || ".join(f"{flag} == 'true'" for flag in flags)
                if key == "ui":
                    selected = f"({selected})"
                ordinary = "success() && !cancelled() && needs.scope.result == 'success' && "
                steps = re.split(r"(?m)^      - ", job.split("    steps:\n", 1)[1])[1:]
                self.assertGreater(len(steps), 2)
                guard = f"always() && (needs.scope.result != 'success' || {invalid})"
                self.assertIn(f"        if: {guard}\n", steps[0])
                self.assertIn("        run: exit 1\n", steps[0])
                self.assertNotIn("continue-on-error", steps[0])
                self.assertIn(f"        if: {ordinary}{unselected}\n", steps[1])
                self.assertIn("        run: echo 'No matching changes'\n", steps[1])
                for step in steps[2:]:
                    if key == "ui" and "name: 保存 UI 耗时与失败截图" in step:
                        condition = ("always() && needs.scope.result == 'success' && "
                                     f"{selected} && !({invalid})")
                        self.assertIn("uses: actions/upload-artifact@v4", step)
                    else:
                        condition = ordinary + selected
                        # The named Node20 check still runs the actual shared
                        # unit suite; only Node24 builds/runs the real runtime.
                        if key == "test" and (step.startswith("uses: actions/setup-python@v5") or
                                             step.startswith("name: 构建统一运行目录") or
                                             step.startswith("name: 端到端烟测") or
                                             step.startswith("name: 性能自检")):
                            condition += " && matrix.node == '24'"
                    self.assertEqual(re.findall(r"(?m)^        if: (.*)$", step), [condition])
        self.assertEqual(re.findall(r"(?m)^      ([a-z]+): \$\{\{ steps.paths.outputs.\1 \}\}$",
                                    jobs["scope"]), list(OUTPUTS))


if __name__ == "__main__":
    unittest.main()
