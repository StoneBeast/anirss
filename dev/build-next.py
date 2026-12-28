"""Package and test Vue for an isolated Next installation or the stable fnOS identity."""
import argparse
import hashlib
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
            raise ValueError("Retired native API dispatcher in compiler output")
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


def stage_stable(root):
    stage_runtime(root)
    if "<title>AniRSS 追番台</title>" not in (root / "app/www/index.html").read_text(encoding="utf8"):
        raise ValueError("Build the stable web frontend first")


SOURCE_RUNTIME_MARKER = ".anirss-source-runtime"
SOURCE_RUNTIME_SIGNATURE = b"AniRSS source runtime\n"


def path_present(path):
    return os.path.lexists(path)


def directory_identity(path):
    stat = path.stat(follow_symlinks=False)
    return stat.st_dev, stat.st_ino


def runtime_identity(target):
    if not path_present(target):
        return None
    marker = target / SOURCE_RUNTIME_MARKER
    if (target.is_symlink() or target.is_junction() or not target.is_dir()
            or marker.is_symlink() or marker.is_junction() or not marker.is_file()
            or marker.read_bytes() != SOURCE_RUNTIME_SIGNATURE or path_present(target / "data")):
        raise ValueError(f"Refusing to replace unrecognized runtime directory: {target}")
    return directory_identity(target)


def move_to_vacant(source, target):
    # Windows rename refuses an existing destination. On POSIX, reserve the
    # vacant name exclusively, then replace only our own empty reservation;
    # an existing or populated user directory must never be replaced.
    if os.name == "nt":
        source.rename(target)
        return
    target.mkdir()
    reserved = directory_identity(target)
    try:
        if (target.is_symlink() or target.is_junction() or directory_identity(target) != reserved
                or any(target.iterdir())):
            raise ValueError(f"Runtime destination changed: {target}")
        source.rename(target)
    except BaseException:
        if (target.is_dir() and not target.is_symlink() and not target.is_junction()
                and directory_identity(target) == reserved):
            try:
                target.rmdir()  # Only the empty reservation, never new contents.
            except OSError:
                pass
        raise


def stage_source_runtime(target):
    # Only replace a directory previously produced by this builder. Assemble the
    # new runtime separately, so a failed build does not destroy the current one.
    target = target.absolute()
    target.parent.mkdir(parents=True, exist_ok=True)
    target = target.parent.resolve(strict=True) / target.name
    initial = runtime_identity(target)
    temp = Path(tempfile.mkdtemp(dir=target.parent, prefix="anirss-source-"))
    temp_identity = directory_identity(temp)
    candidate = temp / "candidate"
    previous = temp / "previous"
    installed = False
    try:
        candidate.mkdir()
        stage_stable(candidate)
        (candidate / SOURCE_RUNTIME_MARKER).write_bytes(SOURCE_RUNTIME_SIGNATURE)
        staged = runtime_identity(candidate)
        if runtime_identity(target) != initial:
            raise ValueError(f"Runtime directory changed while building: {target}")
        if initial is not None:
            move_to_vacant(target, previous)
            if runtime_identity(previous) != initial:
                raise ValueError(f"Runtime directory changed while moving: {previous}")
        move_to_vacant(candidate, target)
        installed = True
        if path_present(previous):
            try:
                if runtime_identity(previous) != initial:
                    raise ValueError(f"Previous runtime changed before cleanup: {previous}")
            except (OSError, ValueError):
                # If someone wrote data through an old open directory after
                # the move, restore it when the new runtime is still untouched.
                if runtime_identity(target) == staged:
                    move_to_vacant(target, candidate)
                    installed = False
                raise
            shutil.rmtree(previous)
    except BaseException:
        if not installed and path_present(previous) and not path_present(target):
            move_to_vacant(previous, target)
        raise
    finally:
        if (not path_present(previous) and temp.is_dir() and not temp.is_symlink()
                and not temp.is_junction() and directory_identity(temp) == temp_identity):
            shutil.rmtree(temp)
        else:
            print(f"Previous runtime preserved at {previous}", file=sys.stderr)


def write_runtime_dockerfile(target):
    # Reuse the runtime stage of the public source Dockerfile when packaging
    # already-built FPK/Next payloads. Only the three COPY sources differ.
    source = (ROOT / "Dockerfile").read_text(encoding="utf8")
    _, sep, runtime = source.partition("# BEGIN ANIRSS RUNTIME\n")
    if not sep or not runtime.startswith("FROM node:24-alpine\n"):
        raise ValueError("Missing runtime stage in Dockerfile")
    for name, dest in (("dist/source-runtime/app/server", "./app/server"),
                       ("dist/source-runtime/app/www", "./app/www"), ("package.json", "./")):
        original = f"COPY --from=build --chown=node:node /build/{name} {dest}"
        packaged = f"COPY --chown=node:node {name.removeprefix('dist/source-runtime/')} {dest}"
        if runtime.count(original) != 1:
            raise ValueError(f"Unexpected Docker runtime COPY: {original}")
        runtime = runtime.replace(original, packaged)
    if "--from=build" in runtime:
        raise ValueError("An unrecognized source build input appeared in the runtime stage")
    with target.open("xb") as output:
        output.write(runtime.encode())


def stage(root, package_version):
    stage_runtime(root)
    if "<title>AniRSS Next</title>" not in (root / "app/www/index.html").read_text(encoding="utf8"):
        raise ValueError("Run npm run build:next first")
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


def unpack(package, target, identity=APP):
    with tarfile.open(package) as outer:
        manifest = outer.extractfile("manifest").read().decode("utf8")
        fields = dict(re.findall(r"^([a-z_]+)[ \t]*=[ \t]*([^\r\n]+)", manifest, re.M))
        version = fields.get("version", "").strip()
        if fields.get("appname", "").strip() != identity or not re.fullmatch(r"2\.0\.[0-9]+", version):
            raise ValueError(f"Expected a {identity} 2.0.N package")
        payload = outer.extractfile("app.tgz").read()
    with tarfile.open(fileobj=io.BytesIO(payload)) as inner:
        inner.extractall(target, filter="data")
    return version


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--version")
    parser.add_argument("--upgrade-from", type=Path, help="Trusted earlier Next FPK for isolated upgrade testing")
    parser.add_argument("--docker-context", type=Path, help="Create a new isolated Docker build directory instead of an FPK")
    parser.add_argument("--stable", action="store_true", help="Build official anirss using the release manifest")
    parser.add_argument("--previous-server", type=Path, help="Trusted 1.16.2 server entry for stable upgrade tests")
    parser.add_argument("--source-runtime", type=Path, help="Stage the stable runtime for a source checkout instead of an FPK")
    parser.add_argument("--runtime-dockerfile", type=Path, help="Write the runtime-only Dockerfile for a prebuilt payload")
    args = parser.parse_args()
    if args.runtime_dockerfile:
        if args.version or args.stable or args.upgrade_from or args.docker_context or args.previous_server or args.source_runtime:
            parser.error("--runtime-dockerfile is independent of FPK and runtime build options")
        write_runtime_dockerfile(args.runtime_dockerfile)
        return
    if args.source_runtime:
        if args.version or args.stable or args.upgrade_from or args.docker_context or args.previous_server:
            parser.error("--source-runtime is independent of FPK and Docker context options")
        stage_source_runtime(args.source_runtime)
        print(args.source_runtime)
        return
    identity = "anirss" if args.stable else APP
    if args.version is None:
        args.version = json.loads((ROOT / "package.json").read_bytes())["version"] if args.stable else "2.0.1"
    if args.stable:
        if args.upgrade_from or args.docker_context:
            parser.error("Stable builds use --previous-server and produce an FPK")
        if json.loads((ROOT / "package.json").read_bytes())["version"] != args.version:
            parser.error("Release version must match package.json")
    elif args.previous_server:
        parser.error("--previous-server requires --stable")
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
            shutil.copyfile(ROOT / "package.json", target / "package.json")
            write_runtime_dockerfile(target / "Dockerfile")
        patch(target / "Dockerfile", 'title="AniRSS"', 'title="AniRSS Next"')
        patch(target / "Dockerfile", '8777', PORT)
        print(target)
        return
    output = ROOT / "dist" / f"{identity}-{args.version}.fpk"
    output.parent.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        root = Path(temp)
        if args.stable:
            stage_stable(root)
        else:
            stage(root, args.version)
        candidate = root / output.name
        subprocess.run([sys.executable, "-X", "utf8", str(ROOT / "dev/build-fpk.py"),
                        "--root", str(root), "--expect-version", args.version, "-o", str(candidate)], check=True)
        target = root / "unpacked"
        if unpack(candidate, target, identity) != args.version:
            raise ValueError("Wrong FPK package version")
        verify_server(root / "app/server", target / "server")
        if args.upgrade_from:
            previous = root / "previous"
            old_version = unpack(args.upgrade_from, previous)
            if int(old_version.split(".")[-1]) >= int(args.version.split(".")[-1]):
                raise ValueError("Upgrade requires a higher package version")
            subprocess.run(["node", "test-upgrade.mjs", str(previous / "server/index.js"),
                            str(target / "server/index.js"), APP_VERSION], cwd=WEB, check=True)
        if args.previous_server:
            subprocess.run(["node", "test-upgrade.mjs", str(args.previous_server.resolve()),
                            str(target / "server/index.js"), args.version, "--stable"], cwd=WEB, check=True)
        if (target / "www/index.html").read_bytes() != (root / "app/www/index.html").read_bytes():
            raise ValueError("Wrong UI in FPK")
        # Exercise the real packaged Fastify entry with the same business,
        # session and cache assertions as the old regression reference.
        for script in ("smoke.js", "perf-check.js"):
            subprocess.run(["node", str(ROOT / "dev" / script), "--entry", str(target / "server/index.js")],
                           cwd=ROOT, check=True, timeout=180)
        if os.name == "posix":
            subprocess.run(["node", str(ROOT / "dev/test-shutdown.js"), identity], cwd=target, check=True, timeout=30)
        with candidate.open("rb") as package_file:
            candidate_sha256 = hashlib.file_digest(package_file, "sha256").hexdigest()
        subprocess.run(["node", "test.mjs"], cwd=WEB, check=True,
                       env={**os.environ, "PACKAGE_ID": identity, "PACKAGE_VERSION": args.version if args.stable else APP_VERSION,
                            "NEXT_PACKAGED_SERVER": str(target / "server/index.js"), "NEXT_PACKAGED_SHA256": candidate_sha256})
        candidate.replace(output)
    print(output)


if __name__ == "__main__":
    main()
