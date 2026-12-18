import unittest
from ci_scope import plan


class ScopeTests(unittest.TestCase):
    def test_docs(self):
        self.assertFalse(plan(["docs/img.png", "README.md"]))

    def test_next(self):
        self.assertEqual(plan(["web/src/App.vue", "docs/test.md"]), {"next"})

    def test_backend(self):
        self.assertEqual(plan(["app/server/rss.js"]), {"lint", "test", "next", "quick"})

    def test_combined(self):
        self.assertEqual(plan(["Dockerfile"]), {"docker", "deploy", "next"})
        self.assertEqual(plan(["Dockerfile", "manifest"]), {"deploy", "next", "docker", "package"})

    def test_fallback(self):
        for path in ["app/server/auth.js", "app/www/app.js", "unknown", ".github/workflows/ci.yml"]:
            self.assertEqual(plan([path, "web/index.html"]), plan([], full=True))


if __name__ == "__main__":
    unittest.main()
