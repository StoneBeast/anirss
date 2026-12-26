"""Exercise the shared server build in a disposable source tree."""
import json
from pathlib import Path
import subprocess
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]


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


if __name__ == "__main__":
    unittest.main()
