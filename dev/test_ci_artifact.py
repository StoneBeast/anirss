"""Dependency-free failures for CI browser/FPK reuse and release handoff."""
import copy
import io
import json
from pathlib import Path
import tarfile
import tempfile
import unittest

from verify_ci_artifact import sha256, verify


class ArtifactTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix="anirss-ci-artifact-")
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.package_dir = self.root / "package"
        self.results_dir = self.root / "results"
        self.package_dir.mkdir()
        self.results_dir.mkdir()
        self.commit = "a" * 40
        self.version = "2.0.0"
        self.app = "anirss"
        self.package = self.package_dir / f"{self.app}-{self.version}.fpk"
        self.make_package(b"appname = anirss\nversion = 2.0.0\n")
        self.result = {"suite": "web/test.mjs", "passed": True, "runtime": "fpk",
                       "commit": self.commit, "app": self.app, "version": self.version,
                       "packageSha256": self.digest, "durationMs": 10000}
        self.write_result()
        (self.results_dir / "console.log").write_text("actual test stdout\nPASS login, session, history, theme\n", encoding="utf-8")

    def make_package(self, content, duplicate=False, aliases=()):
        with tarfile.open(self.package, "w:gz") as archive:
            for _ in range(2 if duplicate else 1):
                member = tarfile.TarInfo("manifest")
                member.size = len(content)
                archive.addfile(member, io.BytesIO(content))
            for name, kind in aliases:
                member = tarfile.TarInfo(name)
                member.type = kind
                if kind == tarfile.REGTYPE:
                    member.size = len(content)
                    archive.addfile(member, io.BytesIO(content))
                else:
                    member.linkname = "manifest"
                    archive.addfile(member)
        self.digest = sha256(self.package)
        (self.package_dir / "SHA256SUMS").write_text(f"{self.digest}  {self.package.name}\n", encoding="utf-8")

    def write_result(self, result=None):
        (self.results_dir / "result.json").write_text(json.dumps(self.result if result is None else result), encoding="utf-8")

    def verify(self, expected_sha=None):
        return verify(self.package_dir, self.results_dir, self.commit, self.app, self.version, expected_sha)

    def test_success_and_producer_digest(self):
        self.assertEqual(self.verify(), self.digest)
        self.assertEqual(self.verify(self.digest), self.digest)
        with self.assertRaisesRegex(ValueError, "producer job output"):
            self.verify("b" * 64)

    def test_rejects_failed_stale_or_wrong_runtime_report(self):
        fields = {"passed": False, "suite": "other", "runtime": "source-runtime", "commit": "b" * 40,
                  "app": "anirss-next", "version": "2.0.1", "packageSha256": "b" * 64,
                  "durationMs": 0}
        for field, value in fields.items():
            with self.subTest(field=field):
                result = copy.copy(self.result)
                result[field] = value
                self.write_result(result)
                with self.assertRaises(ValueError):
                    self.verify()
        self.write_result({})
        with self.assertRaises(ValueError):
            self.verify()

    def test_rejects_missing_artifact_log_or_multiple_packages(self):
        log = self.results_dir / "console.log"
        log.unlink()
        with self.assertRaisesRegex(ValueError, "regular file"):
            self.verify()
        log.write_text("build finished but browser did not run\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "PASS marker"):
            self.verify()
        log.write_text("actual test log\nPASS login, session, history, theme\n", encoding="utf-8")
        unexpected = self.package_dir / "other.fpk"
        unexpected.write_bytes(b"unexpected")
        with self.assertRaisesRegex(ValueError, "exactly one package"):
            self.verify()
        unexpected.unlink()
        self.package.unlink()
        with self.assertRaisesRegex(ValueError, "exactly one package"):
            self.verify()

    def test_rejects_changed_bytes_or_sums(self):
        sums = self.package_dir / "SHA256SUMS"
        sums.write_text(f"{'b'*64}  {self.package.name}\n", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "SHA256SUMS"):
            self.verify()
        sums.write_text(f"{self.digest}  {self.package.name}\n", encoding="utf-8")
        with self.package.open("ab") as package:
            package.write(b"extra bytes")
        with self.assertRaisesRegex(ValueError, "SHA256SUMS"):
            self.verify()

    def test_rejects_wrong_manifest_despite_matching_digest(self):
        for content, duplicate in [(b"appname=anirss-next\nversion=2.0.0\n", False),
                                   (b"appname=anirss\nversion=2.0.1\n", False),
                                   (b"appname=anirss\nversion=2.0.0\nappname=anirss-next\n", False),
                                   (b"appname=anirss\nversion=2.0.0\n", True)]:
            with self.subTest(content=content, duplicate=duplicate):
                self.make_package(content, duplicate)
                self.result["packageSha256"] = self.digest
                self.write_result()
                with self.assertRaisesRegex(ValueError, "manifest"):
                    self.verify()

    def test_rejects_indented_or_comment_decorated_manifest_assignments(self):
        for content in [b"appname=anirss\nversion=2.0.0\n  appname=anirss-next\n",
                        b"appname=anirss\nversion=2.0.0\nversion=9.9.9 # duplicate\n",
                        b"appname=anirss\nversion=2.0.0 # ambiguous\n",
                        b" appname=anirss\nversion=2.0.0\n"]:
            with self.subTest(content=content):
                self.make_package(content)
                self.result["packageSha256"] = self.digest
                self.write_result()
                with self.assertRaisesRegex(ValueError, "manifest"):
                    self.verify()

    def test_rejects_normalized_duplicate_and_linked_manifest_members(self):
        for name, kind in [("./manifest", tarfile.REGTYPE), ("x/../manifest", tarfile.REGTYPE),
                           ("/manifest", tarfile.REGTYPE), (".\\manifest", tarfile.REGTYPE),
                           ("./manifest", tarfile.SYMTYPE), ("manifest", tarfile.LNKTYPE),
                           ("./manifest", tarfile.DIRTYPE)]:
            with self.subTest(name=name, kind=kind):
                self.make_package(b"appname=anirss\nversion=2.0.0\n", aliases=[(name, kind)])
                self.result["packageSha256"] = self.digest
                self.write_result()
                with self.assertRaisesRegex(ValueError, "manifest"):
                    self.verify()


if __name__ == "__main__":
    unittest.main()
