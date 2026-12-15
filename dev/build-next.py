"""Package the compiled Vue UI with an isolated fnOS identity, then test the actual archive."""
import argparse
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
APP = "anirss-next"
TITLE = "AniRSS Next"
# 测试包升级序号只用于 fnOS 清单，应用内版本跟随正式发布目标。
APP_VERSION = "2.0.0"
PORT = "18183"


def patch(path, pattern, replacement):
    text, count = re.subn(pattern, replacement, path.read_text(encoding="utf8"), flags=re.M)
    if not count:
        raise ValueError(f"Missing {pattern} in {path}")
    path.write_bytes(text.encode())


def stage(root, package_version):
    for name in ("LICENSE", "ICON.PNG", "ICON_256.PNG", "manifest"):
        shutil.copyfile(ROOT / name, root / name)
    for name in ("config", "cmd", "wizard", "app/ui", "app/server"):
        shutil.copytree(ROOT / name, root / name)
    shutil.copytree(WEB / "dist", root / "app/www")
    for key, value in {
        "appname": APP, "display_name": TITLE, "version": package_version,
        "desktop_applaunchname": APP + ".main", "service_port": PORT,
        "desc": "Vue 追番测试版，支持搜索、订阅和下载记录。请使用独立测试数据。",
        "changelog": f"AniRSS {APP_VERSION} · Next 独立测试包 {package_version}。",
    }.items():
        patch(root / "manifest", rf"^{key}\s*=.*$", f"{key:<22}= {value}")
    ui = root / "app/ui/config"
    config = json.loads(ui.read_bytes())
    entry = config[".url"].pop("anirss.main")
    entry.update(title=TITLE, port=PORT, desc="AniRSS Next 追番测试版")
    config[".url"][APP + ".main"] = entry
    ui.write_bytes(json.dumps(config, ensure_ascii=False, indent=2).encode())
    patch(root / "config/privilege", '"anirss"', f'"{APP}"')
    for script in ("main", "install_callback", "uninstall_callback"):
        patch(root / "cmd" / script, r"\banirss\b", APP)
    patch(root / "cmd/main", "18181", PORT)
    # Never seed a test installation from a production QBRSS directory.
    patch(root / "app/server/index.js", r"^  migrateLegacyData\(DATA_DIR\);$", "")
    util = root / "app/server/util.js"
    patch(util, "const APP_NAME = 'anirss';", f"const APP_NAME = '{APP}';")
    patch(util, r"const APP_VERSION = '[^']+';", f"const APP_VERSION = '{APP_VERSION}';")
    patch(root / "app/server/auth.js", r"(?<=')anirss_(?=sid'|csrf'|bypass_paused')", "anirss_next_")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", default="2.0.1")
    args = parser.parse_args()
    if not re.fullmatch(r"2\.0\.[0-9]+", args.version):
        parser.error("Expected 2.0.N")
    output = ROOT / "dist" / f"{APP}-{args.version}.fpk"
    output.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        root = Path(temp)
        stage(root, args.version)
        candidate = root / output.name
        subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "dev/build-fpk.py"),
                        "--root", str(root), "-o", str(candidate)], check=True)
        with tarfile.open(candidate) as outer:
            manifest = outer.extractfile("manifest").read().decode("utf8")
            if not re.search(rf"^version[ \t]*=[ \t]*{re.escape(args.version)}[ \t]*$", manifest, re.M):
                raise ValueError("Wrong FPK package version")
            payload = outer.extractfile("app.tgz").read()
        target = root / "unpacked"
        with tarfile.open(fileobj=io.BytesIO(payload)) as inner:
            inner.extractall(target, filter="data")
        if (target / "www/index.html").read_bytes() != (WEB / "dist/index.html").read_bytes():
            raise ValueError("Wrong UI in FPK")
        subprocess.run(["node", "test.mjs"], cwd=WEB, check=True,
                       env={**os.environ, "NEXT_PACKAGED_SERVER": str(target / "server/index.js")})
        candidate.replace(output)
    print(output)


if __name__ == "__main__":
    main()
