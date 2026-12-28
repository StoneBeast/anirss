#!/usr/bin/env node
'use strict';

/**
 * 部署矩阵冒烟：同一份源码按不同「部署形态」装进临时目录，各自用真实的启动方式拉起，
 * 再跑同一套部署契约。目的是替代「手工打包 → 装到 NAS → 点一遍页面」的重复劳动。
 *
 * 覆盖的形态：
 *   release    源码构建后的正式版 Vue + Fastify 运行目录，走 start.sh / start.cmd
 *   docker     按新 Dockerfile 运行层的 COPY 清单组装（只有 server/www + package.json），
 *              用镜像里的生产环境变量（HOST=0.0.0.0 / DATA=/data / NODE_ENV=production）
 *   fpk        真的跑 python dev/build-fpk.py 打成安装包，解包后：
 *                - fpk-payload    直接启动 app.tgz 里的服务端
 *                - fpk-lifecycle  POSIX 上再走 cmd/main start|status|stop，
 *                                 验证 pid、日志、优雅退出与重复启动
 *   migration  旧版 qbrss 数据目录（QBRSS_DATA）在首次启动时自动迁移
 *
 * 每个形态都检查同一组「部署契约」：
 *   健康检查 / 静态资源（ETag 304、gzip）/ 数据目录 == 配置的目录 /
 *   配置写盘 / 重启后配置仍在 / 安装目录不被写脏 / 退出不丢配置
 *
 * 用法：
 *   node dev/deploy-test.js                  # 全部形态
 *   node dev/deploy-test.js --modes release,docker
 *   node dev/deploy-test.js --keep           # 保留临时目录，方便翻日志
 *   ANIRSS_PYTHON=python3 node dev/deploy-test.js
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');
const http = require('http');
const crypto = require('crypto');
const { gunzipSync } = require('zlib');
const assert = require('assert');
const { spawn, spawnSync } = require('child_process');
const { AuthClient } = require('./auth-helper');
const { pythonCommand } = require('./python-command');

const ROOT = path.resolve(__dirname, '..');
const NODE = process.execPath;
const IS_WIN = process.platform === 'win32';
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const ALL_MODES = ['release', 'docker', 'fpk', 'migration'];

const args = parseArgs(process.argv.slice(2));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-deploy-'));
const LOG_DIR = path.join(TMP, 'logs');
const IGNORED_INSTALL_FILES = new Set(['app.sock', 'app.pid', 'app.log']);

function parseArgs(argv) {
  const out = { modes: [], keep: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--keep') out.keep = true;
    else if (a === '--modes') {
      const v = argv[++i];
      if (!v) throw new Error('--modes 需要一个值，例如 --modes release,docker');
      out.modes = v.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a.startsWith('--modes=')) {
      out.modes = a.slice('--modes='.length).split(',').map((s) => s.trim()).filter(Boolean);
    } else if (a === '-h' || a === '--help') {
      console.log('用法：node dev/deploy-test.js [--modes release,docker,fpk,migration] [--keep]');
      process.exit(0);
    } else {
      throw new Error(`不认识的参数：${a}`);
    }
  }
  for (const m of out.modes) {
    if (!ALL_MODES.includes(m)) throw new Error(`未知形态：${m}（可选 ${ALL_MODES.join(' / ')}）`);
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function baseEnv() {
  const env = { ...process.env };
  // 避免把调用者的 ANIRSS_* / QBRSS_* / TRIM_* 带进被测进程，保证每次都是干净环境
  for (const key of Object.keys(env)) {
    if (/^(ANIRSS_|QBRSS_|TRIM_)/.test(key)) delete env[key];
  }
  return env;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function copyInto(destRoot, rel) {
  const from = path.join(ROOT, rel);
  const to = path.join(destRoot, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.cpSync(from, to, { recursive: true });
}

function tailFile(file, bytes = 4000) {
  try {
    const text = fs.readFileSync(file, 'utf8');
    return text.slice(-bytes);
  } catch {
    return '';
  }
}

function rawGet(url, headers) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { headers: headers || {} }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.setTimeout(10000, () => req.destroy(new Error('请求超时')));
  });
}

async function getJson(url, options) {
  const res = await fetch(url, options);
  const body = await res.json();
  return { status: res.status, body };
}

/** 递归记录安装目录里所有文件的哈希，用来证明「运行时不往安装目录写脏」 */
function hashTree(dir, ignoreNames) {
  const out = new Map();
  const walk = (current, rel) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (ignoreNames && ignoreNames.has(entry.name)) continue;
      const abs = path.join(current, entry.name);
      const next = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(abs, next);
      else if (entry.isFile()) out.set(next, crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex'));
    }
  };
  walk(dir, '');
  return out;
}

function spawnLogged(name, command, argv, options) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const logPath = path.join(LOG_DIR, `${name}.log`);
  const fd = fs.openSync(logPath, 'a');
  fs.writeSync(fd, `\n=== ${new Date().toISOString()} ${command} ${argv.join(' ')} ===\n`);
  const child = spawn(command, argv, {
    cwd: options.cwd,
    env: { ...baseEnv(), ...options.env },
    stdio: ['ignore', fd, fd],
    windowsHide: true,
  });
  fs.closeSync(fd);
  let exitInfo = null;
  const done = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      exitInfo = { code, signal };
      resolve(exitInfo);
    });
  });
  const handle = {
    child,
    logPath,
    done,
    get exitInfo() {
      return exitInfo;
    },
  };
  return handle;
}

async function forceKill(handle) {
  if (!handle.child || handle.exitInfo) return;
  if (IS_WIN) {
    spawnSync('taskkill', ['/pid', String(handle.child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    try {
      handle.child.kill('SIGKILL');
    } catch { /* 已退出 */ }
  }
  await Promise.race([handle.done, sleep(3000)]);
}

/** 停止一个直接拉起的进程；POSIX 上先 SIGTERM，给服务端时间 flush 配置 */
async function stopDirect(handle, graceful) {
  if (!handle || handle.exitInfo) return handle ? handle.exitInfo : null;
  const canSignal = graceful && !IS_WIN;
  if (canSignal) {
    try {
      handle.child.kill('SIGTERM');
    } catch { /* 忽略 */ }
  } else {
    await forceKill(handle);
    return handle.exitInfo;
  }
  const info = await Promise.race([handle.done, sleep(6000).then(() => null)]);
  if (!info) {
    await forceKill(handle);
    return handle.exitInfo;
  }
  return info;
}

async function waitReady(handle, url, listenUrl = url, timeoutMs = 25000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (handle.exitInfo) {
      throw new Error(`进程提前退出（code=${handle.exitInfo.code}）\n${tailFile(handle.logPath)}`);
    }
    // Port allocation and spawn are not atomic. Never contact a listener on a
    // reused port until our own child confirms the exact listening address.
    if (tailFile(handle.logPath).split(/\r?\n/).includes(`[anirss] listening on ${listenUrl}`)) {
      try {
        const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(1000) });
        if (res.ok) return await res.json();
      } catch { /* 还没起来 */ }
    }
    await sleep(150);
  }
  throw new Error(`等待 ${url} 超时\n${tailFile(handle.logPath)}`);
}

/** 起一个 `node <script>` 形态的实例并等到健康检查通过 */
async function startNodeInstance(spec) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const proc = spawnLogged(`${spec.name}-${port}`, NODE, [spec.script], {
    cwd: spec.cwd,
    env: { ...spec.env, ANIRSS_PORT: String(port) },
  });
  try {
    const health = await waitReady(proc, url, `http://${spec.env.ANIRSS_HOST || '127.0.0.1'}:${port}`);
    return {
      url,
      port,
      health,
      serverLog: proc.logPath,
      stop: (opts = {}) => stopDirect(proc, opts.graceful !== false),
    };
  } catch (err) {
    await stopDirect(proc, false);
    throw err;
  }
}

/** 起一个走 start.sh / start.cmd 的实例 */
async function startWrapperInstance(spec) {
  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const env = { ...spec.env, ANIRSS_PORT: String(port) };
  const proc = IS_WIN
    ? spawnLogged(`${spec.name}-${port}`, 'cmd.exe', ['/d', '/c', 'start.cmd'], { cwd: spec.cwd, env })
    : spawnLogged(`${spec.name}-${port}`, 'bash', ['start.sh'], { cwd: spec.cwd, env });
  try {
    const health = await waitReady(proc, url);
    return {
      url,
      port,
      health,
      serverLog: proc.logPath,
      stop: (opts = {}) => stopDirect(proc, opts.graceful !== false),
    };
  } catch (err) {
    await stopDirect(proc, false);
    throw err;
  }
}

function assertStateDir(state, dataDir) {
  const norm = (p) => {
    const abs = path.resolve(String(p || ''));
    return IS_WIN ? abs.toLowerCase() : abs;
  };
  assert.strictEqual(norm(state.app.dataDir), norm(dataDir), `状态里的数据目录应为 ${dataDir}`);
}

/** 部署契约：每个形态都要过这一套 */
async function runContract(spec) {
  const checks = [];
  const ok = (label) => checks.push(label);
  const before = hashTree(spec.installRoot, IGNORED_INSTALL_FILES);
  // Prevent testing an empty directory from importing a real legacy install.
  fs.mkdirSync(spec.dataDir, { recursive: true });
  fs.writeFileSync(path.join(spec.dataDir, 'config.json'), '{}', { flag: 'wx' });

  let handle = await spec.start();
  try {
    assert.strictEqual(handle.health.app, 'anirss');
    assert.strictEqual(handle.health.version, VERSION);
    assert.strictEqual(handle.health.port, handle.port);
    ok('健康检查');

    const home = await rawGet(`${handle.url}/`);
    assert.strictEqual(home.status, 200);
    assert.match(home.headers['content-type'] || '', /text\/html/);
    assert.ok(home.headers.etag, '首页应带 ETag');
    const cached = await rawGet(`${handle.url}/`, { 'If-None-Match': home.headers.etag });
    assert.strictEqual(cached.status, 304, 'If-None-Match 应返回 304');
    const index = fs.readFileSync(path.join(spec.wwwRoot, 'index.html'));
    assert.deepStrictEqual(home.body, index);
    assert.match(index.toString(), /<title>AniRSS 追番台<\/title>/);
    assert.strictEqual(home.headers['cache-control'], 'no-store');
    assert.ok(home.headers['content-security-policy']);
    const js = index.toString().match(/src="\.\/(assets\/[^"/]+\.js)"/)[1];
    const css = index.toString().match(/href="\.\/(assets\/[^"/]+\.css)"/)[1];
    for (const [name, mime] of [[js, /javascript/], [css, /text\/css/]]) {
      const asset = await rawGet(`${handle.url}/${name}`, { 'Accept-Encoding': 'gzip' });
      assert.strictEqual(asset.status, 200);
      assert.match(asset.headers['content-type'] || '', mime);
      assert.strictEqual(asset.headers['content-encoding'], 'gzip');
      assert.deepStrictEqual(gunzipSync(asset.body), fs.readFileSync(path.join(spec.wwwRoot, name)));
      assert.strictEqual((await rawGet(`${handle.url}/${name}`, { 'If-None-Match': asset.headers.etag })).status, 304);
    }
    assert.deepStrictEqual((await rawGet(`${handle.url}/app/anirss/`)).body, index);
    assert.strictEqual((await rawGet(`${handle.url}/app.js`)).status, 404);
    assert.strictEqual((await getJson(`${handle.url}/app/anirss/api/state`)).status, 401);
    ok('静态资源 · ETag 304 · gzip');

    // 未认证时 /api/state 必须返回 401，完成后获得持久化会话
    const anon = await getJson(`${handle.url}/api/state`);
    assert.strictEqual(anon.status, 401, '未初始化/未登录访问 /api/state 应返回 401');
    const authClient = new AuthClient(handle.url);
    await authClient.ensureAuthenticated({ username: 'admin', password: 'deploy-password-123', remember: true });

    const state = (await authClient.json('/api/state')).body;
    assertStateDir(state, spec.dataDir);
    assert.ok(Array.isArray(state.subs));
    assert.ok(state.qb && typeof state.qb === 'object');
    ok('鉴权初始化与首启状态');

    const saved = await authClient.json('/api/qb/config', {
      method: 'PUT',
      body: { baseUrl: '', username: 'deploy-check', password: 'secret' },
    });
    assert.strictEqual(saved.status, 200);
    const wrote = (await authClient.json('/api/state')).body;
    assert.strictEqual(wrote.qb.username, 'deploy-check');
    ok('配置写入');
    spec._savedClient = authClient;
  } finally {
    await handle.stop({ graceful: true });
  }

  const configPath = path.join(spec.dataDir, 'config.json');
  assert.ok(fs.existsSync(configPath), `退出后应落盘 ${configPath}`);
  const onDiskRaw = fs.readFileSync(configPath, 'utf8');
  assert.ok(!onDiskRaw.includes('"secret"'), '落盘 config.json 不得明文包含 qB 密码');
  const onDisk = JSON.parse(onDiskRaw);
  assert.strictEqual(onDisk.qb.username, 'deploy-check', '退出后配置应已落盘');
  assert.strictEqual(onDisk.qb.password.$anirssSecret, 1, '落盘 qB 密码应为静态加密信封');
  assert.ok(fs.existsSync(path.join(spec.dataDir, '.secret.key')), '无外部密钥时应生成 .secret.key');
  ok('退出落盘 · 凭据静态加密');

  const logAfterStop = tailFile(handle.serverLog, 6000);
  if (!IS_WIN) {
    assert.match(logAfterStop, /SIGTERM received/, 'POSIX 上应走 SIGTERM 优雅退出');
    ok('优雅退出');
  }

  // 重启：同一个安装目录、同一个数据目录，配置与持久化会话必须还在
  handle = await spec.start();
  try {
    spec._savedClient.baseUrl = handle.url;
    const againRes = await spec._savedClient.json('/api/state');
    assert.strictEqual(againRes.status, 200, '重启后持久化会话应保持有效');
    const again = againRes.body;
    assert.strictEqual(again.qb.username, 'deploy-check', '重启后配置应保持');
    assert.strictEqual(again.qb.hasPassword, true, '重启后加密凭据应正常解密');
    assert.strictEqual(again.app.version, VERSION);
    ok('重启后配置与会话保持');
  } finally {
    await handle.stop({ graceful: true });
  }

  const after = hashTree(spec.installRoot, IGNORED_INSTALL_FILES);
  const changed = [];
  for (const [file, digest] of before) {
    if (after.get(file) !== digest) changed.push(file);
  }
  for (const file of after.keys()) {
    if (!before.has(file)) changed.push(`${file}(新增)`);
  }
  assert.deepStrictEqual(changed, [], `运行不应写脏安装目录：${changed.join(', ')}`);
  ok('安装目录只读');
  return checks;
}

async function prepareRelease() {
  const dir = path.join(TMP, 'release');
  fs.mkdirSync(dir, { recursive: true });
  for (const rel of ['app/server', 'dev/start-source.js', 'package.json', 'start.sh', 'start.cmd', 'LICENSE']) copyInto(dir, rel);
  const launcher = path.join(dir, 'dev/start-source.js');
  const missing = spawnSync(NODE, [launcher], { cwd: dir, env: baseEnv(), encoding: 'utf8', timeout: 5000 });
  assert.strictEqual(missing.status, 1, '未构建的源码入口必须拒绝启动');
  assert.match(missing.stderr, /npm run build:runtime/);
  const missingDirect = spawnSync(NODE, ['.'], { cwd: dir, env: baseEnv(), encoding: 'utf8', timeout: 5000 });
  assert.strictEqual(missingDirect.status, 1, '原 node . 入口不能回退旧版服务');
  assert.match(missingDirect.stderr, /npm run build:runtime/);
  const missingWrapper = IS_WIN
    ? spawnSync('cmd.exe', ['/d', '/c', 'start.cmd'], { cwd: dir, env: baseEnv(), encoding: 'utf8', timeout: 5000 })
    : spawnSync('bash', ['start.sh'], { cwd: dir, env: baseEnv(), encoding: 'utf8', timeout: 5000 });
  assert.strictEqual(missingWrapper.status, 1, '启动脚本应传播未构建错误且不能暂停');
  assert.match(missingWrapper.stderr, /npm run build:runtime/);
  const missingNpm = IS_WIN
    ? spawnSync('cmd.exe', ['/d', '/c', 'npm start'], { cwd: dir, env: baseEnv(), encoding: 'utf8', timeout: 10000 })
    : spawnSync('npm', ['start'], { cwd: dir, env: baseEnv(), encoding: 'utf8', timeout: 10000 });
  assert.strictEqual(missingNpm.status, 1, 'npm start 不能回退旧版服务');
  assert.match(missingNpm.stderr, /npm run build:runtime/);
  assert.ok(!fs.existsSync(path.join(dir, 'data')));
  const runtime = path.join(dir, 'dist/source-runtime');
  fs.cpSync(prepareStableRuntime(), runtime, { recursive: true });
  if (!IS_WIN) fs.chmodSync(path.join(dir, 'start.sh'), 0o755);
  const dataDir = path.join(TMP, 'data', 'release');
  const name = 'release';
  let started = false;
  return {
    name,
    installRoot: dir,
    wwwRoot: path.join(runtime, 'app/www'),
    dataDir,
    start: () => {
      const spec = { name, cwd: dir, script: '.', env: { ANIRSS_HOST: '127.0.0.1', ANIRSS_DATA: dataDir } };
      if (started) return startNodeInstance(spec);
      started = true;
      return startWrapperInstance(spec);
    },
  };
}

let stableRuntime;
function prepareStableRuntime() {
  if (stableRuntime) return stableRuntime;
  const buildWeb = IS_WIN
    ? spawnSync('cmd.exe', ['/d', '/c', 'npm --prefix web run build:stable:web'], { cwd: ROOT, encoding: 'utf8' })
    : spawnSync('npm', ['--prefix', 'web', 'run', 'build:stable:web'], { cwd: ROOT, encoding: 'utf8' });
  assert.strictEqual(buildWeb.status, 0, `构建正式版前端失败：${buildWeb.stderr || buildWeb.stdout}`);
  const target = path.join(TMP, 'stable-runtime');
  const stage = spawnSync(pythonCommand(), ['-X', 'utf8', path.join(ROOT, 'dev/build-next.py'), '--source-runtime', target], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.strictEqual(stage.status, 0, `组装正式运行目录失败：${stage.stderr || stage.stdout}`);
  assert.ok(fs.existsSync(path.join(target, 'app/server/api.bundle.js')));
  assert.ok(!fs.existsSync(path.join(target, 'app/server/native-api.js')));
  stableRuntime = target;
  return stableRuntime;
}

async function prepareDocker() {
  const dir = path.join(TMP, 'docker');
  fs.mkdirSync(dir, { recursive: true });
  // 严格照 Dockerfile 的运行层：不从原始 app/ 拷入兼容页面和 API。
  const runtime = prepareStableRuntime();
  for (const rel of ['app/server', 'app/www']) fs.cpSync(path.join(runtime, rel), path.join(dir, rel), { recursive: true });
  copyInto(dir, 'package.json');
  const dockerfile = spawnSync(pythonCommand(), ['-X', 'utf8', path.join(ROOT, 'dev/build-next.py'), '--runtime-dockerfile', path.join(dir, 'Dockerfile')], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.strictEqual(dockerfile.status, 0, dockerfile.stderr || dockerfile.stdout);
  // Exercise the actual npm CLI in the runtime-only layout (no dev directory).
  // Offline password reset gives the same entry/argument forwarding without
  // leaving an npm -> shell -> server process tree behind on failure.
  const resetDir = path.join(TMP, 'data', 'docker-npm-entry');
  fs.mkdirSync(resetDir, { recursive: true });
  fs.writeFileSync(path.join(resetDir, 'config.json'), '{}');
  assert.ok(!fs.existsSync(path.join(dir, 'dev')));
  const resetOptions = {
    cwd: dir,
    env: { ...baseEnv(), ANIRSS_DATA: resetDir, NODE_ENV: 'production' },
    input: 'isolated-docker-npm-password\n',
    encoding: 'utf8',
    timeout: 10000,
  };
  const args = ['start', '--', '--reset-auth', '--username', 'docker-npm', '--password-stdin'];
  const reset = IS_WIN
    ? spawnSync('cmd.exe', ['/d', '/c', `npm ${args.join(' ')}`], resetOptions)
    : spawnSync('npm', args, resetOptions);
  assert.strictEqual(reset.status, 0, `Docker 运行目录 npm start 失败：${reset.stderr || reset.stdout}`);
  assert.match(reset.stdout, /管理员密码已重置（用户：docker-npm）/);
  assert.ok(!reset.stdout.includes('isolated-docker-npm-password'));
  const dataDir = path.join(TMP, 'data', 'docker');
  const name = 'docker';
  return {
    name,
    installRoot: dir,
    wwwRoot: path.join(dir, 'app/www'),
    dataDir,
    start: () => startNodeInstance({
      name,
      cwd: dir,
      script: 'app/server/index.js',
      env: {
        NODE_ENV: 'production',
        ANIRSS_HOST: '0.0.0.0',
        ANIRSS_DATA: dataDir,
        TZ: 'Asia/Shanghai',
      },
    }),
  };
}

function extractTar(archive, dest) {
  fs.mkdirSync(dest, { recursive: true });
  const res = spawnSync('tar', ['-xzf', archive, '-C', dest], { encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`解包失败 ${archive}：${res.stderr || res.stdout}`);
}

/** 真的构建 FPK，解包成 fnOS 的 target/ 布局 */
async function prepareFpk() {
  const py = pythonCommand();
  const runtime = prepareStableRuntime();
  const fpk = path.join(TMP, 'dist', `anirss-${VERSION}.fpk`);
  fs.mkdirSync(path.dirname(fpk), { recursive: true });
  const build = spawnSync(py, [path.join(ROOT, 'dev', 'build-fpk.py'), '--root', runtime, '--expect-version', VERSION, '-o', fpk], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  if (build.status !== 0) {
    throw new Error(`build-fpk.py 失败：\n${build.stderr || build.stdout}`);
  }
  const outer = path.join(TMP, 'fpk-outer');
  extractTar(fpk, outer);
  for (const rel of ['manifest', 'cmd/main', 'app.tgz', 'config/privilege', 'wizard/uninstall']) {
    assert.ok(fs.existsSync(path.join(outer, rel)), `安装包里缺少 ${rel}`);
  }
  const appdest = path.join(TMP, 'apps', 'anirss', 'target');
  extractTar(path.join(outer, 'app.tgz'), appdest);
  for (const rel of ['server/index.js', 'server/extras.js', 'server/api.bundle.js', 'www/index.html', 'config/privilege']) {
    assert.ok(fs.existsSync(path.join(appdest, rel)), `app.tgz 里缺少 ${rel}`);
  }
  for (const rel of ['server', 'www']) {
    assert.deepStrictEqual(hashTree(path.join(appdest, rel)), hashTree(path.join(runtime, 'app', rel)), `FPK ${rel} 应与源码运行目录逐文件一致`);
  }
  assert.ok(!fs.existsSync(path.join(appdest, 'server/native-api.js')));
  const dataDir = path.join(TMP, 'data', 'fpk');
  return { outer, appdest, dataDir };
}

/** app.tgz 里的服务端能不能直接跑（等价于把包解开后手工启动） */
async function prepareFpkPayload(appdest, dataDir) {
  const name = 'fpk-payload';
  return {
    name,
    installRoot: appdest,
    wwwRoot: path.join(appdest, 'www'),
    dataDir,
    start: () => startNodeInstance({
      name,
      cwd: appdest,
      script: 'server/index.js',
      env: {
        NODE_ENV: 'production',
        ANIRSS_HOST: '127.0.0.1',
        ANIRSS_DATA: dataDir,
      },
    }),
  };
}

/** 走 fnOS 生命周期脚本：cmd/main start|status|stop（Windows 没有 bash 语义，跳过） */
async function prepareFpkLifecycle(outer, appdest) {
  const name = 'fpk-lifecycle';
  const dataDir = path.join(TMP, 'data', 'fpk-lifecycle');
  const vardir = path.join(TMP, 'apps', 'anirss', 'var');
  const nodeDir = path.dirname(NODE);
  let lastPort = 0;
  const call = (action) => spawnSync('bash', [path.join(outer, 'cmd', 'main'), action], {
    env: {
      ...baseEnv(),
      PATH: `${nodeDir}${path.delimiter}${process.env.PATH || ''}`,
      TRIM_APPDEST: appdest,
      TRIM_PKGVAR: vardir,
      TRIM_APPNAME: 'anirss',
      TRIM_SERVICE_PORT: String(lastPort),
      ANIRSS_DATA: dataDir,
      ANIRSS_HOST: '127.0.0.1',
    },
    encoding: 'utf8',
  });
  return {
    name,
    installRoot: appdest,
    wwwRoot: path.join(appdest, 'www'),
    dataDir,
    start: async () => {
      lastPort = await freePort();
      const started = call('start');
      assert.strictEqual(started.status, 0, `cmd/main start 失败：${started.stdout || started.stderr}`);
      const status = call('status');
      assert.strictEqual(status.status, 0, 'cmd/main status 应报告运行中');
      assert.ok(fs.existsSync(path.join(vardir, 'app.pid')), '应写入 pid 文件');
      const url = `http://127.0.0.1:${lastPort}`;
      const probe = { get exitInfo() { return null; }, logPath: path.join(vardir, 'app.log') };
      let health;
      try {
        health = await waitReady(probe, url);
      } catch (err) {
        call('stop');
        throw err;
      }
      return {
        url,
        port: lastPort,
        health,
        serverLog: path.join(vardir, 'app.log'),
        stop: async () => {
          const stopped = call('stop');
          assert.strictEqual(stopped.status, 0, `cmd/main stop 失败：${stopped.stdout || stopped.stderr}`);
          return { code: 0, signal: null };
        },
      };
    },
  };
}

/** 旧版 qbrss 数据目录迁移：QBRSS_DATA 里的 config.json 应被搬到新目录 */
async function runMigration() {
  const dir = path.join(TMP, 'migration');
  fs.mkdirSync(dir, { recursive: true });
  for (const rel of ['dev/start-source.js', 'package.json']) copyInto(dir, rel);
  fs.cpSync(prepareStableRuntime(), path.join(dir, 'dist/source-runtime'), { recursive: true });
  const legacy = path.join(TMP, 'legacy-qbrss');
  const dataDir = path.join(TMP, 'data', 'migration');
  fs.mkdirSync(legacy, { recursive: true });
  fs.writeFileSync(path.join(legacy, 'config.json'), JSON.stringify({
    version: 1,
    qb: { baseUrl: '', username: 'legacy-user', password: 'legacy-plain-password', skipTlsVerify: false },
    subs: [],
    paths: [],
    bases: [],
    extras: [],
    downloads: [],
    logs: [],
  }, null, 2));

  const port = await freePort();
  const url = `http://127.0.0.1:${port}`;
  const proc = spawnLogged('migration', NODE, ['dev/start-source.js'], {
    cwd: dir,
    env: {
      ANIRSS_HOST: '127.0.0.1',
      ANIRSS_PORT: String(port),
      ANIRSS_DATA: dataDir,
      QBRSS_DATA: legacy,
    },
  });
  try {
    const health = await waitReady(proc, url);
    assert.strictEqual(health.app, 'anirss');
    const migClient = new AuthClient(url);
    await migClient.ensureAuthenticated({ username: 'admin', password: 'migration-pass-123' });
    const state = (await migClient.json('/api/state')).body;
    assert.strictEqual(state.qb.username, 'legacy-user', '应迁移旧配置');
    assert.strictEqual(state.qb.hasPassword, true, '旧版明文密码迁移后应保持有效');
    const log = tailFile(proc.logPath, 8000);
    assert.match(log, /已从旧数据目录迁移/, '日志里应说明迁移来源');
    assert.match(log, /静态加密存储/, '日志里应说明明文凭据迁移');
    const migratedRaw = fs.readFileSync(path.join(dataDir, 'config.json'), 'utf8');
    assert.ok(!migratedRaw.includes('legacy-plain-password'), '迁移后的 config.json 不得保留明文密码');
    assert.strictEqual(JSON.parse(migratedRaw).qb.password.$anirssSecret, 1, '迁移后的 qB 密码应为密文');
    assert.ok(fs.existsSync(path.join(dataDir, '.secret.key')), '迁移后应生成本地 .secret.key');
    return ['旧数据目录迁移', '迁移后配置生效', '旧版明文凭据自动加密'];
  } finally {
    await stopDirect(proc, true);
  }
}

async function main() {
  const modes = args.modes.length ? args.modes : ALL_MODES;
  console.log(`部署矩阵：${modes.join(' / ')}（临时目录 ${TMP}）`);
  const results = [];

  for (const mode of modes) {
    try {
      let checks;
      if (mode === 'migration') {
        checks = await runMigration();
      } else if (mode === 'release') {
        checks = await runContract(await prepareRelease());
      } else if (mode === 'docker') {
        checks = await runContract(await prepareDocker());
      } else if (mode === 'fpk') {
        const { outer, appdest, dataDir } = await prepareFpk();
        const payloadChecks = await runContract(await prepareFpkPayload(appdest, dataDir));
        let lifecycleChecks = [];
        if (!IS_WIN) {
          lifecycleChecks = await runContract(await prepareFpkLifecycle(outer, appdest));
        }
        checks = [
          ...payloadChecks.map((c) => `包内启动/${c}`),
          ...(IS_WIN
            ? ['生命周期脚本（POSIX 专属，本机跳过）']
            : lifecycleChecks.map((c) => `cmd\\/main/${c}`)),
        ];
      }
      results.push({ mode, ok: true });
      console.log(`✓ ${mode}\n    ${checks.join('\n    ')}`);
    } catch (err) {
      results.push({ mode, ok: false, error: err });
      console.error(`✗ ${mode}：${err.message}`);
    }
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n部署矩阵：${results.length - failed.length}/${results.length} 通过`);
  if (args.keep || failed.length) console.log(`临时目录保留在 ${TMP}`);
  else fs.rmSync(TMP, { recursive: true, force: true });
  process.exitCode = failed.length ? 1 : 0;
}

main().catch((err) => {
  console.error('部署矩阵异常：', err && err.stack ? err.stack : err);
  console.log(`临时目录保留在 ${TMP}`);
  process.exitCode = 1;
});
