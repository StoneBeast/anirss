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


def stage_server(target):
    result = subprocess.run(["node", "dev/build-server.js", "--list"], cwd=ROOT,
                            check=True, stdout=subprocess.PIPE)
    for name in json.loads(result.stdout):
        if name == "native-api.js":
            continue
        dest = target / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / "app/server" / name, dest)


def verify_server(source, unpacked):
    expected = {file.relative_to(source) for file in source.rglob("*") if file.is_file()}
    actual = {file.relative_to(unpacked) for file in unpacked.rglob("*") if file.is_file()}
    if Path("native-api.js") in actual:
        raise ValueError("Next FPK includes the native API dispatcher")
    required = {Path(name) for name in ("api.bundle.js", "libarchive/libarchive.wasm", "libarchive/index.js",
                                       "THIRD-PARTY.txt", "index.js", "cli.js", "media-rename-regex.js")}
    if required - actual:
        raise ValueError(f"Missing required server files: {sorted(required - actual)}")
    if expected != actual:
        raise ValueError(f"Unexpected FPK server file list: {sorted(expected ^ actual)}")
    for name in sorted(expected):
        if (unpacked / name).read_bytes() != (source / name).read_bytes():
            raise ValueError(f"Wrong server file in FPK: {name}")


def stage_runtime(root):
    for name in ("LICENSE", "ICON.PNG", "ICON_256.PNG", "manifest"):
        shutil.copyfile(ROOT / name, root / name)
    for name in ("config", "cmd", "wizard", "app/ui"):
        shutil.copytree(ROOT / name, root / name)
    stage_server(root / "app/server")
    shutil.copytree(WEB / "dist", root / "app/www")
    subprocess.run(["node", "dev/bundle-server.js", str((root / "app/server").resolve())],
                   cwd=ROOT, check=True)
    decoder = ROOT / "node_modules/libarchive-wasm/dist"
    runtime = root / "app/server/libarchive"
    runtime.mkdir()
    for file in [*decoder.glob("*.js"), decoder / "libarchive.wasm"]:
        shutil.copyfile(file, runtime / file.name)
    with (root / "app/server/THIRD-PARTY.txt").open("ab") as notices:
        notices.write((ROOT / "dev/libarchive-notices.txt").read_bytes())
    patch(root / "app/server/util.js", "const BUNDLED_API = false;", "const BUNDLED_API = true;")


def stage(root, package_version):
    stage_runtime(root)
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


def unpack(package, target):
    with tarfile.open(package) as outer:
        manifest = outer.extractfile("manifest").read().decode("utf8")
        fields = dict(re.findall(r"^([a-z_]+)[ \t]*=[ \t]*([^\r\n]+)", manifest, re.M))
        version = fields.get("version", "").strip()
        if fields.get("appname", "").strip() != APP or not re.fullmatch(r"2\.0\.[0-9]+", version):
            raise ValueError("Expected an anirss-next 2.0.N package")
        payload = outer.extractfile("app.tgz").read()
    with tarfile.open(fileobj=io.BytesIO(payload)) as inner:
        inner.extractall(target, filter="data")
    return version


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", default="2.0.1")
    parser.add_argument("--upgrade-from", type=Path, help="Trusted earlier Next FPK for isolated upgrade testing")
    parser.add_argument("--docker-context", type=Path, help="Create a new isolated Docker build directory instead of an FPK")
    args = parser.parse_args()
    if not re.fullmatch(r"2\.0\.[0-9]+", args.version):
        parser.error("Expected 2.0.N")
    if args.docker_context:
        if args.upgrade_from:
            parser.error("--upgrade-from requires FPK mode")
        target = args.docker_context
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            stage(root, args.version)
            if not (root / "app/www/index.html").is_file():
                raise ValueError("Build web/dist first")
            target.mkdir(parents=True)
            for name in ("server", "www"):
                shutil.copytree(root / "app" / name, target / "app" / name)
            for name in ("Dockerfile", "package.json"):
                shutil.copyfile(ROOT / name, target / name)
        patch(target / "Dockerfile", 'title="AniRSS"', 'title="AniRSS Next"')
        patch(target / "Dockerfile", 'node:20-alpine', 'node:24-alpine')
        patch(target / "Dockerfile", '8777', PORT)
        print(target)
        return
    output = ROOT / "dist" / f"{APP}-{args.version}.fpk"
    output.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        root = Path(temp)
        stage(root, args.version)
        candidate = root / output.name
        subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "dev/build-fpk.py"),
                        "--root", str(root), "-o", str(candidate)], check=True)
        target = root / "unpacked"
        if unpack(candidate, target) != args.version:
            raise ValueError("Wrong FPK package version")
        verify_server(root / "app/server", target / "server")
        if args.upgrade_from:
            previous = root / "previous"
            old_version = unpack(args.upgrade_from, previous)
            if int(old_version.split(".")[-1]) >= int(args.version.split(".")[-1]):
                raise ValueError("Upgrade requires a higher package version")
            subprocess.run(["node", "test-upgrade.mjs", str(previous / "server/index.js"),
                            str(target / "server/index.js"), APP_VERSION], cwd=WEB, check=True)
        if (target / "www/index.html").read_bytes() != (WEB / "dist/index.html").read_bytes():
            raise ValueError("Wrong UI in FPK")
        if os.name == "posix":
            subprocess.run(["node", str(ROOT / "dev/test-shutdown.js")], cwd=target, check=True, timeout=30)
        subprocess.run(["node", "test.mjs"], cwd=WEB, check=True,
                       env={**os.environ, "NEXT_PACKAGED_SERVER": str(target / "server/index.js")})
        candidate.replace(output)
    print(output)


if __name__ == "__main__":
    main()
