import ast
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
                needs = "[scope, package]" if key in ("docker", "ui") else "scope"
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
                extra_guard = (" || (needs.scope.outputs.package != 'true' && needs.scope.outputs.package != 'false')"
                               f" || ({selected} && needs.package.result != 'success')") if key == "ui" else ""
                if key == "docker":
                    extra_guard = (" || (needs.scope.outputs.package != 'true' && needs.scope.outputs.package != 'false')"
                                   f" || ({selected} && (needs.scope.outputs.package != 'true' || needs.package.result != 'success'))")
                guard = f"always() && (needs.scope.result != 'success' || {invalid}{extra_guard})"
                self.assertIn(f"        if: {guard}\n", steps[0])
                self.assertIn("        run: exit 1\n", steps[0])
                self.assertNotIn("continue-on-error", steps[0])
                self.assertIn(f"        if: {ordinary}{unselected}\n", steps[1])
                self.assertIn("        run: echo 'No matching changes'\n", steps[1])
                for step in steps[2:]:
                    if key == "ui" and "name: 保存 UI 耗时与失败截图" in step:
                        condition = ("always() && needs.scope.result == 'success' && "
                                     f"{selected} && !({invalid}) && needs.scope.outputs.package == 'false'")
                        self.assertIn("uses: actions/upload-artifact@v4", step)
                    elif key == "package" and "name: 保存正式 FPK 浏览器耗时与失败截图" in step:
                        condition = "always() && needs.scope.result == 'success' && needs.scope.outputs.package == 'true'"
                        self.assertIn("uses: actions/upload-artifact@v4", step)
                    else:
                        condition = ordinary + selected
                        if key == "ui" and not step.startswith("uses: actions/checkout@v4"):
                            reuse = (step.startswith("uses: actions/download-artifact@v4") or
                                     step.startswith("name: 核验同次正式 FPK 浏览器验收结果"))
                            condition += " && needs.scope.outputs.package == " + ("'true'" if reuse else "'false'")
                        if key == "docker":
                            condition += " && needs.scope.outputs.package == 'true' && needs.package.result == 'success'"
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

    def test_ui_reuses_only_same_run_stable_package_and_keeps_fallback(self):
        text = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        jobs = dict(re.findall(r"(?ms)^  ([a-z]+):\n(.*?)(?=^  [a-z]+:\n|\Z)",
                               text.split("jobs:\n", 1)[1]))
        ui, package = jobs["ui"], jobs["package"]
        self.assertEqual(ui.count("uses: actions/download-artifact@v4"), 2)
        self.assertIn("name: anirss-fpk\n          path: dist/tested-fpk", ui)
        self.assertIn("name: ui-results\n          path: dist/ui-results", ui)
        self.assertNotIn("run-id:", ui)  # artifact download defaults to the current run
        self.assertIn('python3 dev/verify_ci_artifact.py --package-dir dist/tested-fpk --results-dir dist/ui-results --commit "$GITHUB_SHA" --version "$VERSION"', ui)
        self.assertIn("npm run test:ui 2>&1 | tee dist/ui-results/console.log", ui)
        self.assertIn('npm --prefix web run build:stable -- --version "$VERSION"', package)
        self.assertIn('export ANIRSS_UI_RESULTS="$PWD/dist/ui-results"', package)
        self.assertIn('python3 dev/verify_ci_artifact.py --package-dir dist --results-dir dist/ui-results --commit "$GITHUB_SHA" --version "$VERSION"', package)
        self.assertIn("name: ui-results\n          path: dist/ui-results/", package)
        self.assertIn("name: anirss-fpk", package)
        self.assertIn("if-no-files-found: error", package)

    def test_release_handoff_keeps_read_only_candidate_and_both_publish_gates(self):
        text = (ROOT / ".github/workflows/release.yml").read_text(encoding="utf-8")
        jobs = dict(re.findall(r"(?ms)^  ([a-z]+):\n(.*?)(?=^  [a-z]+:\n|\Z)",
                               text.split("jobs:\n", 1)[1]))
        self.assertEqual(set(jobs), {"test", "ui", "fpk", "docker"})
        candidate, publish = jobs["ui"], jobs["fpk"]
        self.assertIn("permissions:\n  contents: read", text)
        self.assertNotIn("contents: write", candidate)
        self.assertNotIn("gh release", candidate)
        self.assertNotIn("docker/build-push", candidate)
        self.assertIn("ref: dde2db7521355d1195a8a48bd4e35ca180b54553", candidate)
        self.assertIn('--previous-server ../dist/baseline/app/server/index.js', candidate)
        self.assertIn('npm --prefix web run build:stable', candidate)
        self.assertIn('candidate_sha256: ${{ steps.candidate.outputs.sha256 }}', candidate)
        self.assertIn('python3 dev/verify_ci_artifact.py --package-dir dist --results-dir dist/ui-results --commit "$GITHUB_SHA" --version "$VERSION"', candidate)
        self.assertIn('name: anirss-release-candidate', candidate)
        self.assertIn("needs: [test, ui]", publish)
        self.assertNotIn("if: always()", publish)
        self.assertIn("contents: write", publish)
        self.assertIn("uses: actions/download-artifact@v4", publish)
        self.assertIn("name: anirss-release-candidate", publish)
        self.assertNotIn("run-id:", publish)
        self.assertIn("CANDIDATE_SHA256: ${{ needs.ui.outputs.candidate_sha256 }}", publish)
        self.assertIn('python3 dev/verify_ci_artifact.py --package-dir dist/candidate --results-dir dist/candidate/ui-results --commit "$GITHUB_SHA" --version "$VERSION" --expected-sha "$CANDIDATE_SHA256"', publish)
        self.assertLess(publish.index("dev/verify_ci_artifact.py"), publish.index("gh release view"))
        self.assertIn("name: anirss-fpk-${{ steps.version.outputs.version }}", publish)
        self.assertIn("if: github.event_name == 'push'", publish)
        self.assertIn("needs: fpk", jobs["docker"])
        self.assertIn("if: github.event_name == 'push' || inputs.push_image", jobs["docker"])
        self.assertIn("name: anirss-fpk-${{ env.VERSION }}", jobs["docker"])

    def test_retry_replaces_same_run_artifacts_without_parallel_producers(self):
        ci = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        release = (ROOT / ".github/workflows/release.yml").read_text(encoding="utf-8")

        def uploads(text):
            jobs = dict(re.findall(r"(?ms)^  ([a-z]+):\n(.*?)(?=^  [a-z]+:\n|\Z)",
                                   text.split("jobs:\n", 1)[1]))
            found = []
            for job, content in jobs.items():
                for step in re.split(r"(?m)^      - ", content):
                    if "uses: actions/upload-artifact@v4" not in step:
                        continue
                    name = re.search(r"(?m)^          name: (.+)$", step).group(1)
                    self.assertIn("          overwrite: true\n", step)
                    self.assertNotIn("run_attempt", name)
                    found.append((job, name, step))
            return found

        ci_uploads = uploads(ci)
        self.assertEqual({(job, name) for job, name, _ in ci_uploads}, {
            ("next", "anirss-next-image"), ("next", "anirss-next-fpk"),
            ("package", "anirss-fpk"), ("package", "ui-results"), ("ui", "ui-results"),
        })
        self.assertEqual(len(ci_uploads), 5)
        # These are the only same-name producers. Their conditions remain
        # mutually exclusive even when a failed job is retried in this run.
        self.assertIn("needs.scope.outputs.package == 'true'", next(step for job, name, step in ci_uploads if (job, name) == ("package", "ui-results")))
        self.assertIn("needs.scope.outputs.package == 'false'", next(step for job, name, step in ci_uploads if (job, name) == ("ui", "ui-results")))
        release_uploads = uploads(release)
        self.assertEqual({(job, name) for job, name, _ in release_uploads}, {
            ("ui", "anirss-release-candidate"), ("ui", "release-ui-results"),
            ("fpk", "anirss-fpk-${{ steps.version.outputs.version }}"),
        })
        self.assertEqual(len(release_uploads), 3)

    def test_docker_requires_selected_successful_package_before_download(self):
        text = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        docker = text.split("\n  docker:\n", 1)[1]
        guard = re.search(r"(?m)^        if: (always\(\).*?)$", docker).group(1)
        download = re.search(r"(?m)^      - uses: actions/download-artifact@v4\n        if: (.*)$", docker).group(1)

        def evaluate(expression, package, package_result, docker=True, scope="success"):
            values = {"always()": True, "success()": True, "cancelled()": False,
                      "needs.scope.result": scope, "needs.scope.outputs.docker": str(docker).lower(),
                      "needs.scope.outputs.package": package, "needs.package.result": package_result}
            for field, value in values.items():
                expression = expression.replace(field, repr(value))
            expression = expression.replace("&&", " and ").replace("||", " or ")
            expression = re.sub(r"!(?!=)", " not ", expression)
            parsed = ast.parse(expression.strip(), mode="eval")
            allowed = (ast.Expression, ast.BoolOp, ast.UnaryOp, ast.Compare, ast.Constant,
                       ast.And, ast.Or, ast.Not, ast.Eq, ast.NotEq)
            self.assertTrue(all(isinstance(node, allowed) for node in ast.walk(parsed)))
            return eval(compile(parsed, "<CI guard>", "eval"), {"__builtins__": {}}, {})

        for package, package_result in [("false", "success"), ("", "success"), ("yes", "success"),
                                        ("true", "failure"), ("true", "cancelled"), ("true", "skipped")]:
            with self.subTest(package=package, result=package_result):
                self.assertTrue(evaluate(guard, package, package_result))
                self.assertFalse(evaluate(download, package, package_result))
        self.assertFalse(evaluate(guard, "true", "success"))
        self.assertTrue(evaluate(download, "true", "success"))
        self.assertFalse(evaluate(guard, "false", "success", docker=False))
        self.assertFalse(evaluate(download, "false", "success", docker=False))
        self.assertTrue(evaluate(guard, "true", "success", scope="failure"))
        self.assertFalse(evaluate(download, "true", "success", scope="failure"))

    def test_reused_reports_live_as_long_as_their_packages(self):
        ci = (ROOT / ".github/workflows/ci.yml").read_text(encoding="utf-8")
        release = (ROOT / ".github/workflows/release.yml").read_text(encoding="utf-8")
        package = ci.split("\n  package:\n", 1)[1].split("\n  docker:\n", 1)[0]
        ui = ci.split("\n  ui:\n", 1)[1].split("\n  package:\n", 1)[0]
        self.assertRegex(package, r"(?s)name: ui-results\s+path: dist/ui-results/\s+overwrite: true\s+retention-days: 7")
        self.assertRegex(ui, r"(?s)name: ui-results\s+path: dist/ui-results/\s+overwrite: true\s+retention-days: 3")
        self.assertRegex(release, r"(?s)name: anirss-release-candidate\s+path: \|.*?overwrite: true\s+retention-days: 30")


if __name__ == "__main__":
    unittest.main()
