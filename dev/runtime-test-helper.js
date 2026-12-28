'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

const ROOT = path.resolve(__dirname, '..');

// Keep the old dispatcher available as an explicit regression reference while
// running the exact same assertions against the supported packaged entrypoints.
function testTarget(args) {
  if (args.length === 0 || (args.length === 1 && args[0] === '--legacy')) {
    return { entry: path.join(ROOT, 'dev/start-legacy.js'), app: 'anirss', version: require('../package.json').version, bundled: false };
  }
  let entry;
  let server;
  if (args.length === 1 && args[0] === '--runtime') {
    entry = path.join(ROOT, 'dev/start-source.js');
    server = path.join(ROOT, 'dist/source-runtime/app/server');
  } else if (args.length === 2 && args[0] === '--entry') {
    entry = path.resolve(args[1]);
    server = path.dirname(entry);
  } else {
    throw new Error('Usage: [--legacy | --runtime | --entry <built server/index.js>]');
  }
  for (const file of [entry, path.join(server, 'index.js'), path.join(server, 'api.bundle.js'), path.join(server, '../www/index.html')]) {
    assert.ok(fs.statSync(file, { throwIfNoEntry: false })?.isFile(), `Build runtime first: missing ${file}`);
  }
  assert.ok(!fs.existsSync(path.join(server, 'native-api.js')), 'Bundled runtime must not contain the legacy dispatcher');
  const { APP_NAME, APP_VERSION, BUNDLED_API } = require(path.join(server, 'util.js'));
  assert.strictEqual(BUNDLED_API, true);
  assert.ok(['anirss', 'anirss-next'].includes(APP_NAME), `Unexpected runtime ${APP_NAME}`);
  return { entry, app: APP_NAME, version: APP_VERSION, bundled: true, www: path.join(server, '../www') };
}

function cleanEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(ANIRSS_|QBRSS_|TRIM_|NODE_OPTIONS$)/i.test(key)));
}

async function withTestWorkspace(parent, prefix, run) {
  fs.mkdirSync(parent, { recursive: true });
  const base = fs.realpathSync(parent);
  const dir = fs.mkdtempSync(path.join(base, prefix));
  try {
    return await run(dir);
  } finally {
    if (path.dirname(dir) !== base || !path.basename(dir).startsWith(prefix)) throw new Error(`Unexpected test directory: ${dir}`);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  }
}

async function freePort() {
  const server = net.createServer();
  await once(server.listen(0, '127.0.0.1'), 'listening');
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

function launch(target, options = {}) {
  const child = spawn(process.execPath, [target.entry, ...(options.args || [])], {
    cwd: ROOT,
    env: { ...cleanEnv(), ...options.env },
    stdio: [options.stdin ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let output = '';
  let pending = '';
  let result;
  let spawnError;
  const listening = new Set();
  const collect = (chunk) => {
    output = (output + chunk.toString()).slice(-16000);
    if (options.logFile) fs.appendFileSync(options.logFile, chunk);
  };
  child.on('error', (error) => { spawnError = error; });
  child.stdout.on('data', (chunk) => {
    collect(chunk);
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    for (const line of lines) if (line.startsWith('[anirss] listening on ')) listening.add(line.slice('[anirss] listening on '.length));
  });
  child.stderr.on('data', collect);
  const done = new Promise((resolve) => child.once('close', (code, signal) => {
    result = { code, signal, error: spawnError };
    resolve(result);
  }));
  return { child, done, listening, get result() { return result; }, get output() { return output; } };
}

async function waitHealthy(service, origin, target) {
  for (let i = 0; i < 150; i++) {
    if (service.result) throw new Error(`Test service exited before listening: ${service.output}`);
    // A free port can be reused before the child binds it. Never send an HTTP
    // request until our own child reports listening on the exact origin.
    if (service.listening.has(origin)) {
      let response;
      try { response = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(1000) }); } catch { /* retry */ }
      if (response?.ok) {
        const body = await response.json();
        assert.strictEqual(body.ok, true);
        assert.strictEqual(body.app, target.app);
        assert.strictEqual(body.version, target.version);
        assert.strictEqual(body.port, Number(new URL(origin).port));
        return body;
      }
    }
    await delay(100);
  }
  throw new Error(`Test service did not start at ${origin}: ${service.output}`);
}

async function stopService(service) {
  if (!service || service.result) return;
  service.child.kill('SIGTERM');
  const timer = setTimeout(() => service.child.kill('SIGKILL'), 5000);
  try { await service.done; } finally { clearTimeout(timer); }
}

async function exitCode(service, timeout = 10000) {
  const controller = new AbortController();
  try {
    const result = await Promise.race([service.done, delay(timeout, null, { signal: controller.signal })]);
    if (!result) throw new Error(`Test service failed to exit: ${service.output}`);
    if (result.error) throw result.error;
    return result.code;
  } finally {
    controller.abort();
    await stopService(service);
  }
}

module.exports = { testTarget, cleanEnv, withTestWorkspace, freePort, launch, waitHealthy, stopService, exitCode };
