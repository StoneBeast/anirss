"""Exercise the shared server build in a disposable source tree."""
import json
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch


ROOT = Path(__file__).resolve().parents[1]


class RuntimeInputsTest(unittest.TestCase):
    def test_extracted_web_resources(self):
        # The original resource bytes were verified before the reviewed removal.
        # The canonical shared resources must now be standalone build inputs.
        shared = ROOT / "web/src/shared"
        for name in ("ui.mjs", "style.css", "style-classic.css", "auth.css", "favicon.png", "apple-touch-icon.png"):
            self.assertTrue((shared / name).is_file(), name)
        self.assertFalse((ROOT / "app/www/app.js").exists())
        for source in [ROOT / "web/index.html", *(ROOT / "web/src").rglob("*.ts"), *(ROOT / "web/src").rglob("*.vue")]:
            self.assertNotIn("app/www", source.read_text(encoding="utf8"), str(source))
        rules = (ROOT / ".dockerignore").read_text(encoding="utf8")
        self.assertNotIn("!app/www/", rules)
        self.assertIn("!web/src/shared/ui.mjs\n", rules)
        self.assertIn("!web/src/shared/favicon.png\n", rules)
        self.assertIn("!web/src/shared/apple-touch-icon.png\n", rules)

    def test_optimized_python_probe(self):
        probe = subprocess.check_output([
            "node", "-e",
            "require('./dev/python-command').pythonCommand({}, (_, args) => {"
            "process.stdout.write(args[1]); return {status: 0}; });",
        ], cwd=ROOT, text=True)
        for minor, expected in [(11, 1), (12, 0), (13, 0)]:
            with self.subTest(minor=minor):
                script = f"import sys; sys.version_info = (3, {minor}, 0); {probe}"
                result = subprocess.run([sys.executable, "-O", "-c", script], check=False)
                self.assertEqual(result.returncode, expected)

    def test_docker_allowlist_does_not_reopen_parent_directories(self):
        rules = (ROOT / ".dockerignore").read_text(encoding="utf8").splitlines()
        rules = [line.strip().rstrip("/") for line in rules if line.strip() and not line.startswith("#")]
        self.assertEqual(rules[0], "**")
        for path in ["web/node_modules/local.js", "web/.env", "web/dist/index.html",
                     "app/www/app.js", "dev/.env", "server/.env"]:
            for parent in Path(path).parents:
                self.assertNotIn("!" + parent.as_posix(), rules)


class ServerBuildTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.src = self.root / "server/src"
        self.out = self.root / "app/server"
        self.src.mkdir(parents=True)
        self.out.mkdir(parents=True)
        config = json.loads((ROOT / "server/tsconfig.json").read_text(encoding="utf8"))
        config["compilerOptions"]["types"] = []
        (self.root / "server/tsconfig.json").write_text(json.dumps(config), encoding="utf8")
        eslint = json.dumps(str(ROOT / "eslint.config.js"))
        (self.root / "eslint.config.js").write_text(f"module.exports = require({eslint});", encoding="utf8")
        (self.src / "cli.ts").write_bytes(b"#!/usr/bin/env node\nexport const value = 1;\n")

    def build(self, *args):
        return subprocess.run(["node", str(ROOT / "dev/build-server.js"), *args],
                              cwd=self.root, capture_output=True, text=True, encoding="utf8")

    def test_verified_outputs(self):
        cli = self.out / "cli.js"
        self.assertNotEqual(self.build("--list").returncode, 0)
        self.assertFalse(cli.exists())
        result = self.build("--write")
        self.assertEqual(result.returncode, 0, result.stderr)
        original = cli.read_bytes()
        self.assertTrue(original.startswith(b"#!/usr/bin/env node\n// Generated from server/src/"))
        (self.out / "local.js").write_bytes(b"// not a compiler output\n")
        result = self.build("--list")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), ["cli.js"])
        cli.write_bytes(original + b"// stale\n")
        result = self.build("--list")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, "")
        self.assertEqual(cli.read_bytes(), original + b"// stale\n")
        cli.write_bytes(original)
        (self.out / "orphan.js").write_bytes(original)
        self.assertIn("no TypeScript source", self.build("--list").stderr)

    def test_stage_server(self):
        stage = runpy.run_path(str(ROOT / "dev/build-next.py"))["stage_server"]
        target = self.root / "stage"
        for name in ("cli.js", "native-api.js", "local.js"):
            (self.out / name).write_bytes(name.encode())
        manifest = subprocess.CompletedProcess([], 0, stdout=b'["cli.js"]')
        with patch.dict(stage.__globals__, ROOT=self.root), patch.object(subprocess, "run", return_value=manifest):
            stage(target)
        self.assertEqual(list(target.iterdir()), [target / "cli.js"])
        self.assertEqual((target / "cli.js").read_bytes(), b"cli.js")
        retired = subprocess.CompletedProcess([], 0, stdout=b'["native-api.js"]')
        with patch.dict(stage.__globals__, ROOT=self.root), patch.object(subprocess, "run", return_value=retired):
            with self.assertRaisesRegex(ValueError, "Retired native API"):
                stage(self.root / "retired")

    def test_unpacked_server(self):
        verify = runpy.run_path(str(ROOT / "dev/build-next.py"))["verify_server"]
        for name in ("index.js", "cli.js", "media-rename-regex.js", "api.bundle.js", "THIRD-PARTY.txt",
                     "libarchive/libarchive.wasm", "libarchive/index.js", "engine.js"):
            file = self.out / name
            file.parent.mkdir(exist_ok=True)
            file.write_bytes(name.encode())
        unpacked = self.root / "unpacked"
        shutil.copytree(self.out, unpacked)
        verify(self.out, unpacked)
        extra = unpacked / "local.js"
        extra.write_bytes(b"local")
        with self.assertRaisesRegex(ValueError, "local.js"):
            verify(self.out, unpacked)
        extra.unlink()
        (unpacked / "engine.js").write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "Wrong server file.*engine.js"):
            verify(self.out, unpacked)
        (unpacked / "engine.js").unlink()
        with self.assertRaisesRegex(ValueError, "engine.js"):
            verify(self.out, unpacked)

    def test_source_runtime_replacement(self):
        stage = runpy.run_path(str(ROOT / "dev/build-next.py"))["stage_source_runtime"]
        target = self.root / "runtime"

        def write_candidate(root):
            (root / "new.js").write_text("new", encoding="utf8")

        with patch.dict(stage.__globals__, stage_stable=write_candidate):
            stage(target)
            self.assertEqual((target / "new.js").read_text(encoding="utf8"), "new")
            (target / "old.js").write_text("old", encoding="utf8")
            stage(target)
            self.assertFalse((target / "old.js").exists())

        def fail_candidate(root):
            (root / "new.js").write_text("incomplete", encoding="utf8")
            raise ValueError("invalid build")

        with patch.dict(stage.__globals__, stage_stable=fail_candidate):
            with self.assertRaisesRegex(ValueError, "invalid build"):
                stage(target)
        self.assertEqual((target / "new.js").read_text(encoding="utf8"), "new")

        (target / "data").mkdir()
        with self.assertRaisesRegex(ValueError, "unrecognized runtime"):
            stage(target)
        self.assertTrue((target / "data").is_dir())
        unknown = self.root / "unknown"
        unknown.mkdir()
        with self.assertRaisesRegex(ValueError, "unrecognized runtime"):
            stage(unknown)

    def test_source_runtime_revalidates_after_build_and_move(self):
        stage = runpy.run_path(str(ROOT / "dev/build-next.py"))["stage_source_runtime"]
        target = self.root / "runtime"

        def new_candidate(root):
            (root / "new.js").write_text("new", encoding="utf8")

        def appeared(root):
            new_candidate(root)
            target.mkdir()
            (target / "keep.txt").write_text("keep", encoding="utf8")

        with patch.dict(stage.__globals__, stage_stable=appeared):
            with self.assertRaisesRegex(ValueError, "unrecognized runtime|changed"):
                stage(target)
        self.assertEqual((target / "keep.txt").read_text(encoding="utf8"), "keep")

        # A real generated directory may acquire a data directory while the
        # new build is running. Preserve both the original runtime and data.
        other = self.root / "runtime2"
        with patch.dict(stage.__globals__, stage_stable=new_candidate):
            stage(other)

        def data_appeared(root):
            new_candidate(root)
            (other / "data").mkdir()
            (other / "data/keep.txt").write_text("keep", encoding="utf8")

        with patch.dict(stage.__globals__, stage_stable=data_appeared):
            with self.assertRaisesRegex(ValueError, "unrecognized runtime"):
                stage(other)
        self.assertEqual((other / "data/keep.txt").read_text(encoding="utf8"), "keep")

        moved = self.root / "runtime3"
        with patch.dict(stage.__globals__, stage_stable=new_candidate):
            stage(moved)
        rename = Path.rename

        def post_move(self, dest):
            result = rename(self, dest)
            if self == moved and Path(dest).name == "previous":
                (result / "data").mkdir()
                (result / "data/keep.txt").write_text("keep", encoding="utf8")
            return result

        with patch.dict(stage.__globals__, stage_stable=new_candidate), patch.object(Path, "rename", post_move):
            with self.assertRaisesRegex(ValueError, "unrecognized runtime"):
                stage(moved)
        self.assertEqual((moved / "data/keep.txt").read_text(encoding="utf8"), "keep")

        late = self.root / "runtime4"
        with patch.dict(stage.__globals__, stage_stable=new_candidate):
            stage(late)

        def after_install(self, dest):
            result = rename(self, dest)
            if self.name == "candidate" and Path(dest) == late:
                (self.parent / "previous/data").mkdir()
                (self.parent / "previous/data/keep.txt").write_text("keep", encoding="utf8")
            return result

        with patch.dict(stage.__globals__, stage_stable=new_candidate), patch.object(Path, "rename", after_install):
            with self.assertRaisesRegex(ValueError, "unrecognized runtime"):
                stage(late)
        self.assertEqual((late / "data/keep.txt").read_text(encoding="utf8"), "keep")
        self.assertFalse(list(self.root.glob("anirss-source-*")))

    def test_shared_docker_runtime(self):
        write = runpy.run_path(str(ROOT / "dev/build-next.py"))["write_runtime_dockerfile"]
        out = self.root / "Dockerfile.runtime"
        write(out)
        runtime = out.read_text(encoding="utf8")
        self.assertTrue(runtime.startswith("FROM node:24-alpine\n"))
        self.assertNotIn("--from=build", runtime)
        self.assertNotIn("npm ci", runtime)
        for copy in ("app/server ./app/server", "app/www ./app/www", "package.json ./"):
            self.assertIn(f"COPY --chown=node:node {copy}\n", runtime)
        self.assertIn('CMD ["node", "app/server/index.js"]', runtime)
        self.assertIn("test ! -e app/server/native-api.js", runtime)
        with self.assertRaises(FileExistsError):
            write(out)


if __name__ == "__main__":
    unittest.main()
