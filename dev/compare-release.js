'use strict';

// Run real, unpacked entrypoints; only disposable data, loopback and synthetic fixtures.
const assert = require('node:assert/strict');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:net');
const { createServer: createHttpServer } = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { performance } = require('node:perf_hooks');
const os = require('node:os');
const { AuthClient, extractSetCookies } = require('./auth-helper');

const [root, mode, seconds, idleSeconds = '30', idleSamples = '3'] = process.argv.slice(2);
const host = '127.0.0.1';
const credentials = { username: 'comparison-admin', password: 'comparison-only-Aa1!', remember: true };
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(ANIRSS_|QBRSS_|TRIM_|NODE_OPTIONS$)/i.test(key)));
let allRoutes;
const publicRoutes = new Set(['GET /api/health', 'GET /api/auth/status', 'POST /api/auth/setup', 'POST /api/auth/login', 'POST /api/auth/recover', 'POST /api/auth/bypass', 'POST /api/auth/logout']);
const commonHeaders = ['content-type', 'cache-control', 'x-content-type-options', 'referrer-policy', 'vary', 'content-encoding', 'content-security-policy'];
const fixtureEpoch = 1700000000000;

const seed = () => ({
  qb: { baseUrl: '', username: '', password: '' },
  subs: [{ id: 's_fixture', name: 'Fixture', url: 'http://127.0.0.1:1/feed', enabled: false, intervalMin: 10, seen: {}, createdAt: fixtureEpoch, updatedAt: fixtureEpoch }],
  downloads: Array.from({ length: 1010 }, (_, i) => ({ id: `d_${i}`, subId: 's_fixture', title: `Fixture - ${i + 1}`, status: 'ok', createdAt: fixtureEpoch + i, dedupe: true })),
  logs: [{ id: 'l_fixture', level: 'info', msg: 'fixture', at: fixtureEpoch }],
});

async function allocatePort() {
  const server = createServer();
  server.listen(0, host);
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function service(label, name, callback, options = {}) {
  const data = path.join(root, name, label);
  await fs.mkdir(data, { recursive: true });
  if (!options.restart) await fs.writeFile(path.join(data, 'config.json'), JSON.stringify(seed()));
  const port = options.port ?? await allocatePort();
  const origin = `http://${host}:${port}`;
  const entry = path.join(root, label, 'server', 'index.js');
  const childEnv = { ...env, ANIRSS_DATA: data, ANIRSS_HOST: host, ANIRSS_PORT: String(port), ...options.env };
  const started = performance.now();
  const child = spawn(process.execPath, [...(options.preload ? ['--require', options.preload] : []), entry], { env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = once(child, 'close');
  let output = '';
  let pending = '';
  let announced = false;
  const collect = (chunk) => { output = (output + chunk).slice(-10000); };
  child.stdout.on('data', (chunk) => {
    collect(chunk);
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    if (lines.some((line) => line === `[anirss] listening on ${origin}`)) announced = true;
  });
  child.stderr.on('data', collect);
  try {
    let payload;
    for (let tries = 0; tries < (options.startAttempts ?? 400); tries++) {
      if (child.exitCode !== null || child.signalCode !== null) throw new Error(`${label} premature exit: ${output}`);
      // Closing an ephemeral reservation before spawn leaves a bind race. Never send even a
      // health request until this child has announced a successful listen on the exact origin.
      if (announced) {
        let health;
        try {
          health = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(500) });
        } catch { /* listener may not be ready to respond yet */ }
        if (health) {
          if (health.ok) {
            payload = await health.json();
            assert.equal(child.exitCode, null, 'spawned service exited during health check');
            assert.equal(child.signalCode, null, 'spawned service was signalled during health check');
            assert.equal(payload.ok, true);
            assert.equal(payload.app, label === 'next' ? 'anirss-next' : 'anirss');
            assert.equal(payload.port, port);
            assert.equal(payload.socket, false);
            break;
          }
          await health.arrayBuffer();
        }
      }
      await delay(10);
    }
    assert(payload, `${label} startup timeout or missing listen announcement: ${output}`);
    const startupMs = performance.now() - started;
    return await callback({ child, origin, data, startupMs, client: new AuthClient(origin) });
  } finally {
    child.kill();
    const timer = setTimeout(() => child.kill('SIGKILL'), 6000);
    try { await closed; } finally { clearTimeout(timer); }
  }
}

function semanticCookies(headers) {
  return extractSetCookies(headers).map((raw) => {
    const [pair, ...attrs] = raw.split(';').map((part) => part.trim());
    const eq = pair.indexOf('=');
    const name = pair.slice(0, eq).replace(/^anirss_next_/, 'anirss_');
    assert.match(name, /^anirss_(sid|csrf|bypass_paused)$/);
    const cookie = pair.slice(eq + 1);
    if (cookie) assert(name === 'anirss_bypass_paused' ? cookie === '1' : cookie.length > 20);
    return { name, populated: !!cookie, attrs: attrs.map((attr) => attr.replace(/^Max-Age=(\d+)$/i, (_, n) => `Max-Age=${Number(n) >= 2591998 && Number(n) <= 2592000 ? '2592000' : n}`)).sort() };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

async function observation(res, normalize = (body) => body) {
  const raw = await res.text();
  const body = raw ? JSON.parse(raw) : null;
  return { status: res.status, headers: Object.fromEntries(commonHeaders.map((key) => [key, res.headers.get(key)])), cookies: semanticCookies(res.headers), body: normalize(body) };
}

function authBody(body) {
  if (body?.csrfToken) {
    assert.equal(typeof body.csrfToken, 'string');
    assert(body.csrfToken.length > 20);
    body.csrfToken = '<token>';
  }
  return body;
}

function basesBody(body) {
  for (const base of body.bases) {
    assert.equal(typeof base.createdAt, 'number');
    delete base.createdAt;
  }
  return body;
}

function subsBody(body) {
  for (const sub of body.subs) {
    assert.equal(typeof sub.now, 'number');
    delete sub.now;
  }
  return body;
}

function proxyBody(body, label) {
  // Next added optional per-purpose proxy scopes; old configurations default to all.
  if (label === 'next') {
    assert.deepEqual(body.proxy.scopes, ['rss', 'search', 'metadata', 'images', 'torrents', 'subtitles', 'updates']);
    delete body.proxy.scopes;
  } else {
    assert(!Object.hasOwn(body.proxy, 'scopes'));
  }
  return body;
}

function stateBody(body, label) {
  assert.equal(typeof body.app.startedAt, 'number');
  assert.equal(typeof body.app.serverTime, 'number');
  assert.equal(typeof body.app.revision, 'number');
  for (const key of ['version', 'dataDir']) assert.equal(typeof body.app[key], 'string');
  for (const key of ['version', 'startedAt', 'serverTime', 'dataDir', 'revision']) delete body.app[key];
  // 服务启动日志/首次设置管理员日志是每个独立实例的真实运行记录。
  body.logs = body.logs.filter((log) => log.id === 'l_fixture');
  assert.deepEqual(body.logs, seed().logs);
  return proxyBody(subsBody(basesBody(body)), label);
}

async function trace(label) {
  let client;
  const result = {};
  await service(label, 'contract', async (svc) => {
    client = svc.client;
    const take = async (key, endpoint, opts, transform) => {
      result[key] = await observation(await client.raw(endpoint, opts), transform);
      return result[key];
    };
    await take('health', '/api/health', {}, (body) => {
      assert.equal(body.app, label === 'next' ? 'anirss-next' : 'anirss');
      assert.equal(typeof body.version, 'string');
      assert.equal(typeof body.uptime, 'number');
      assert.equal(typeof body.port, 'number');
      delete body.app; delete body.version; delete body.uptime; delete body.port;
      return body;
    });
    for (const [method, endpoint] of allRoutes) {
      if (publicRoutes.has(`${method} ${endpoint}`)) continue;
      const response = await take(`anonymous ${method} ${endpoint}`, endpoint, { method });
      assert.equal(response.status, 401, endpoint);
    }
    for (const endpoint of ['/api/auth/setup', '/api/auth/login', '/api/auth/recover', '/api/auth/bypass']) {
      const response = await take(`missing pre-CSRF ${endpoint}`, endpoint, { method: 'POST', skipCsrf: true, body: {} });
      assert.equal(response.status, 403);
    }
    const st = await client.status();
    assert.equal(st.body.initialized, false);
    result.status = { body: authBody(st.body), cookies: semanticCookies(st.headers) };
    const setup = await client.json('/api/auth/setup', { method: 'POST', body: credentials });
    assert.equal(setup.status, 201);
    result.setup = { body: authBody(setup.body), cookies: semanticCookies(setup.headers) };
    for (const [method, endpoint] of allRoutes) {
      if (method === 'GET' || publicRoutes.has(`${method} ${endpoint}`)) continue;
      const response = await take(`missing-CSRF ${method} ${endpoint}`, endpoint, { method, skipCsrf: true });
      assert.equal(response.status, 403, endpoint);
    }
    for (const endpoint of ['/api/auth/security', '/api/bases', '/api/paths', '/api/subs', '/api/extras', '/api/downloads?limit=5', '/api/subs/missing/items', '/api/image', '/api/cover/missing', '/api/search', '/api/hardlink/probe']) {
      const transform = endpoint === '/api/bases' ? basesBody : endpoint === '/api/subs' ? subsBody : undefined;
      await take(`read ${endpoint}`, endpoint, {}, transform);
    }
    await take('qb status', '/api/qb/status', {}, (body) => {
      if (Object.hasOwn(body, 'at')) {
        assert.equal(typeof body.at, 'number');
        delete body.at;
      }
      return body;
    });
    await take('logs', '/api/logs', {}, (body) => {
      assert.deepEqual(body.logs.filter((log) => log.id === 'l_fixture'), seed().logs);
      for (const log of body.logs) assert.equal(typeof log, 'object');
      body.logs = body.logs.filter((log) => log.id === 'l_fixture');
      return body;
    });
    const exported = await client.raw('/api/export');
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get('content-disposition'), /^attachment; filename="anirss-backup-[0-9-]+\.json"$/);
    result.export = await observation(exported, (body) => {
      assert.equal(typeof body.version, 'string');
      assert.equal(typeof body.exportedAt, 'string');
      delete body.version;
      delete body.exportedAt;
      return proxyBody(body, label);
    });
    for (const [endpoint, body] of [
      ['/api/guess-episode', { title: 'Fixture - 01' }],
      ['/api/resolve', { url: 'invalid' }],
      ['/api/preview', { url: 'invalid' }],
      ['/api/extras/upload', {}],
      ['/api/extras', {}],
      ['/api/extras/preview-paths', {}],
      ['/api/subs', {}],
    ]) {
      const result = await take(`local body ${endpoint}`, endpoint, { method: 'POST', body });
      assert(result.status !== 500, endpoint);
    }
    await take('malformed import', '/api/import', { method: 'POST', body: '{', headers: { 'Content-Type': 'application/json' } });
    const state = await client.raw('/api/state');
    assert.equal(state.status, 200);
    const etag = state.headers.get('etag');
    assert(etag);
    result.state = await observation(state, (body) => stateBody(body, label));
    const hit = await client.raw('/api/state', { headers: { 'If-None-Match': etag, 'X-AniRSS-Poll': '1' } });
    assert.equal(hit.headers.get('etag'), etag);
    assert.equal(hit.status, 304);
    result.state304 = await observation(hit);
    await take('toggle', '/api/subs/s_fixture/toggle', { method: 'POST', body: { enabled: false } }, (body) => {
      if (body.sub) { assert.equal(typeof body.sub.updatedAt, 'number'); delete body.sub.updatedAt; }
      subsBody({ subs: [body.sub] });
      return body;
    });
    const updateSub = await take('update-sub', '/api/subs/s_fixture', { method: 'PUT', body: { name: 'Edited fixture' } }, (body) => {
      assert.equal(body.sub.name, 'Edited fixture');
      assert.equal(typeof body.sub.updatedAt, 'number');
      delete body.sub.updatedAt;
      subsBody({ subs: [body.sub] });
      return body;
    });
    assert.equal(updateSub.status, 200);
    await take('invalid-path', '/api/paths', { method: 'POST', body: { root: 'relative', name: 'fixture' } });
    await take('save-proxy', '/api/proxy', { method: 'PUT', body: { enabled: true, host: '' } }, (body) => proxyBody(body, label));
    await take('base-forbidden', '/api/bases', { method: 'POST', body: {} });
    await take('save qb', '/api/qb/config', { method: 'PUT', body: { baseUrl: '', username: 'fixture' } });
    await take('save hardlink', '/api/hardlink', { method: 'PUT', body: { mode: 'mirror' } });
    await take('allow redownload', '/api/downloads/d_0/allow-redownload', { method: 'POST' }, (body) => {
      assert.equal(typeof body.record.updatedAt, 'number');
      delete body.record.updatedAt;
      return body;
    });
    const downloads = await client.json('/api/downloads?limit=1000');
    assert.equal(downloads.body.downloads.length, 1000);
    const cleared = await take('clear downloads', '/api/downloads', { method: 'DELETE' });
    assert.equal(cleared.body.cleared, 1010);
    await take('missing-sub', '/api/subs/missing', { method: 'DELETE' });
    for (const [method, endpoint] of allRoutes) {
      if (method === 'GET' || !endpoint.includes('/missing')) continue;
      await take(`missing ID ${method} ${endpoint}`, endpoint, { method, body: {} });
    }
    const pathResponse = await client.raw('/api/paths', { method: 'POST', body: { name: 'Fixture library', root: svc.data } });
    result.create = await observation(pathResponse, (body) => {
      assert.match(body.path.id, /^p_/);
      assert.equal(typeof body.path.createdAt, 'number');
      assert.equal(body.path.root, svc.data);
      body.path.id = '<id>';
      body.path.root = '<disposable directory>';
      delete body.path.createdAt;
      return body;
    });
    assert.equal(result.create.status, 201);
    const saved = await client.raw('/api/state', { headers: { 'If-None-Match': etag, 'X-AniRSS-Poll': '1' } });
    assert.equal(saved.status, 200);
    await saved.arrayBuffer();
  });
  await service(label, 'contract', async (svc) => {
    client.baseUrl = svc.origin;
    const current = await client.json('/api/subs');
    assert.equal(current.status, 200, 'restart restores session');
    assert.equal(current.body.subs[0].enabled, false);
    assert.equal(current.body.subs[0].name, 'Edited fixture');
    result.restarted = subsBody(current.body);
    for (const sub of result.restarted.subs) {
      assert.equal(typeof sub.updatedAt, 'number');
      delete sub.updatedAt;
    }
    const afterRestart = await client.json('/api/state');
    assert.equal(afterRestart.body.downloads.length, 0);
    assert.equal(afterRestart.body.hardlink.mode, 'mirror');
    assert.equal(afterRestart.body.qb.username, 'fixture');
    const paths = await client.json('/api/paths');
    assert.equal(paths.body.paths.length, 1);
    assert.equal(paths.body.paths[0].name, 'Fixture library');
    const savedPath = paths.body.paths[0];
    assert.equal(savedPath.root, svc.data);
    result.deletePath = await observation(await client.raw(`/api/paths/${savedPath.id}`, { method: 'DELETE' }));
    assert.equal(result.deletePath.status, 200);
    assert.deepEqual((await client.json('/api/paths')).body.paths, []);
    const logout = await client.raw('/api/auth/logout', { method: 'POST' });
    result.logout = await observation(logout);
    assert.equal((await client.raw('/api/state')).status, 401);
    await client.status();
    const login = await client.json('/api/auth/login', { method: 'POST', body: credentials });
    assert.equal(login.status, 200);
    result.login = { body: authBody(login.body), cookies: semanticCookies(login.headers) };
  }, { restart: true });
  return result;
}

// A fake occupant must never receive even a health probe when the actual child fails to bind.
async function portIsolation() {
  let contacts = 0;
  let reportedApp = 'anirss';
  const occupied = createHttpServer((_req, res) => {
    contacts++;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ ok: true, app: reportedApp, port: occupied.address().port, socket: false }));
  });
  occupied.listen(0, host);
  await once(occupied, 'listening');
  try {
    for (const label of ['legacy', 'next']) {
      reportedApp = label === 'next' ? 'anirss-next' : 'anirss';
      await assert.rejects(service(label, 'occupied-port', () => assert.fail('should never call test callback'),
        { port: occupied.address().port, startAttempts: 150 }), /premature exit|missing listen announcement/);
    }
    assert.equal(contacts, 0);
    console.log(JSON.stringify({ portIsolation: { occupied: true, foreignContacts: contacts } }));
  } finally {
    await new Promise((resolve, reject) => occupied.close((error) => error ? reject(error) : resolve()));
  }
}

async function contract() {
  const old = await trace('legacy');
  const next = await trace('next');
  const differences = [];
  for (const key of Object.keys(old)) {
    try { assert.deepEqual(next[key], old[key]); } catch (error) { differences.push(key); console.error(key, error.message.slice(0, 2500)); }
  }
  assert.equal(differences.length, 0, `wire differences: ${differences.join(', ')}`);
  console.log(JSON.stringify({ contract: Object.keys(old).length, routes: allRoutes.length, status: 'passed' }));
}

// Advance only the service's Date.now, via a disposable preload. No AuthManager state,
// clocks on the host, storage timestamps or source files of either distribution are changed.
async function expiry(label) {
  const day = 24 * 60 * 60 * 1000;
  const start = Date.now();
  const clock = path.join(root, `clock-${label}.txt`);
  const preload = path.join(root, `clock-${label}.cjs`);
  await fs.writeFile(preload, "const fs = require('node:fs'); Date.now = () => Number(fs.readFileSync(process.env.COMPARISON_CLOCK, 'utf8'));");
  const advance = (offset) => fs.writeFile(clock, String(start + offset));
  const options = { preload, env: { COMPARISON_CLOCK: clock } };
  await advance(0);
  const results = {};
  let absolute, idle, short;
  await service(label, 'expiry', async (svc) => {
    const login = async (remember) => {
      const client = new AuthClient(svc.origin);
      const st = await client.status();
      const response = await client.json(st.body.initialized ? '/api/auth/login' : '/api/auth/setup', { method: 'POST', body: { ...credentials, remember } });
      assert.equal(response.status, st.body.initialized ? 200 : 201);
      const session = semanticCookies(response.headers).find((cookie) => cookie.name === 'anirss_sid');
      assert(session?.populated);
      assert(session.attrs.includes('HttpOnly'));
      assert(session.attrs.includes('SameSite=Lax'));
      assert.equal(session.attrs.includes('Max-Age=2592000'), remember);
      return client;
    };
    idle = await login(true);
    short = await login(false);
    absolute = await login(true);
    const poll = async (client, key, expected) => {
      const status = await client.status();
      assert.equal(status.body.authenticated, expected === 200);
      const response = await client.raw('/api/state', { headers: { 'X-AniRSS-Poll': '1' } });
      assert.equal(response.status, expected, key);
      await response.arrayBuffer();
      results[key] = expected;
    };
    const touch = async (offset) => {
      await advance(offset);
      const response = await absolute.raw('/api/subs');
      assert.equal(response.status, 200);
      await response.arrayBuffer();
    };
    await advance(day - 1);
    await poll(short, 'short immediately before expiry', 200);
    await advance(day);
    await poll(short, 'short absolute/idle boundary', 401);
    await touch(6 * day);
    await poll(idle, 'remembered poll on day 6', 200);
    await advance(7 * day - 1);
    await poll(idle, 'remembered idle immediately before boundary', 200);
    await advance(7 * day);
    await poll(idle, 'remembered idle boundary', 401);
    for (const elapsed of [12, 18, 24, 29]) await touch(elapsed * day);
    await advance(30 * day - 1);
    await poll(absolute, 'remembered absolute immediately before boundary', 200);
    // Wait for the real delayed persistence of the most recent valid touch on Windows.
    // Do not alter a session record to force expiry.
    await delay(500);
  }, options);
  await service(label, 'expiry', async (svc) => {
    for (const client of [short, idle, absolute]) client.baseUrl = svc.origin;
    for (const [client, name, expected] of [[short, 'restarted short', 401], [idle, 'restarted idle', 401], [absolute, 'restarted remembered before absolute expiry', 200]]) {
      const response = await client.raw('/api/state', { headers: { 'X-AniRSS-Poll': '1' } });
      assert.equal(response.status, expected, name);
      await response.arrayBuffer();
      results[name] = expected;
    }
    await advance(30 * day);
    const response = await absolute.raw('/api/state', { headers: { 'X-AniRSS-Poll': '1' } });
    assert.equal(response.status, 401);
    results['remembered absolute boundary despite active use'] = response.status;
    await response.arrayBuffer();
  }, { ...options, restart: true });
  return results;
}

const round = (value) => Math.round(value * 100) / 100;
const quantile = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b);
  assert(sorted.length);
  return round(sorted[Math.ceil(sorted.length * q) - 1]);
};
const summary = (samples) => ({ count: samples.length, p50Ms: quantile(samples, 0.5), p95Ms: quantile(samples, 0.95), maxMs: round(Math.max(...samples)) });

async function rssMiB(pid) {
  if (process.platform === 'win32') {
    const value = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-Process -Id ${pid} -ErrorAction Stop).WorkingSet64`], { encoding: 'utf8' }).trim();
    assert(Number(value) > 0);
    return round(Number(value) / 1024 / 1024);
  }
  if (process.platform === 'linux') {
    const status = await fs.readFile(`/proc/${pid}/status`, 'utf8');
    const value = Number(status.match(/^VmRSS:\s+(\d+) kB$/m)?.[1]);
    assert(value > 0);
    return round(value / 1024);
  }
  const value = Number(execFileSync('ps', ['-o', 'rss=', '-p', String(pid)], { encoding: 'utf8' }).trim());
  assert(value > 0);
  return round(value / 1024);
}

async function pollState(client, ifNoneMatch) {
  const start = performance.now();
  const headers = { 'X-AniRSS-Poll': '1', ...(ifNoneMatch ? { 'If-None-Match': ifNoneMatch } : {}) };
  const res = await client.raw('/api/state', { headers });
  const body = await res.arrayBuffer();
  if (res.status === 304) assert.equal(body.byteLength, 0);
  else assert.equal(res.status, 200);
  return { ms: performance.now() - start, status: res.status, etag: res.headers.get('etag') };
}

async function fixedLoad(client, tag, conditional, count) {
  const times = [];
  // Four workers / fixed count. Warm keep-alive connections before measurement.
  for (let i = 0; i < count; i += 4) {
    const wave = await Promise.all(Array.from({ length: 4 }, () => pollState(client, conditional ? tag : undefined)));
    for (const result of wave) {
      assert.equal(result.status, conditional ? 304 : 200);
      times.push(result.ms);
    }
  }
  return times;
}

async function measure(label, durationMs) {
  return service(label, 'perf', async ({ child, client }) => {
    await delay(1000);
    const idleMiB = await rssMiB(child.pid);
    await client.ensureAuthenticated(credentials);
    const response = await client.raw('/api/state');
    assert.equal(response.status, 200);
    let tag = response.headers.get('etag');
    const gzipBytes = Number(response.headers.get('content-length'));
    const identityBytes = (await response.arrayBuffer()).byteLength;
    assert(tag && gzipBytes > 0 && gzipBytes < identityBytes);
    await fixedLoad(client, tag, false, 80);
    const full = summary(await fixedLoad(client, tag, false, 500));
    const notModified = summary(await fixedLoad(client, tag, true, 500));
    const warmMiB = await rssMiB(child.pid);
    const samples = [{ elapsedSec: 0, rssMiB: warmMiB }];
    const timings = [];
    let hits = 0;
    let misses = 0;
    const begin = performance.now();
    let nextSample = 30000;
    let nextMutation = 30000;
    let writeNumber = 0;
    while (performance.now() - begin < durationMs) {
      const elapsed = performance.now() - begin;
      if (elapsed >= nextMutation) {
        const changed = await client.raw('/api/subs/s_fixture', { method: 'PUT', body: { name: `Fixture ${++writeNumber}` } });
        assert.equal(changed.status, 200);
        await changed.arrayBuffer();
        nextMutation += 30000;
      }
      const wave = await Promise.all(Array.from({ length: 4 }, () => pollState(client, tag)));
      for (const result of wave) {
        timings.push(result.ms);
        if (result.status === 304) hits++;
        else { misses++; tag = result.etag; }
      }
      if (elapsed >= nextSample) {
        samples.push({ elapsedSec: round(elapsed / 1000), rssMiB: await rssMiB(child.pid) });
        nextSample += 30000;
        console.log(JSON.stringify({ soakProgress: label, sample: samples.at(-1), hits, misses }));
      }
      await delay(Math.max(0, 1000 - (performance.now() - begin - elapsed)));
    }
    const elapsedSec = round((performance.now() - begin) / 1000);
    samples.push({ elapsedSec, rssMiB: await rssMiB(child.pid) });
    return { idleMiB, warmMiB, full, notModified, identityBytes, gzipBytes, soak: { elapsedSec, hits, misses, writes: writeNumber, ...summary(timings), rss: samples, rssDeltaMiB: round(samples.at(-1).rssMiB - warmMiB), peakMiB: Math.max(...samples.map((sample) => sample.rssMiB)) } };
  });
}

// Measure state() rebuild count separately; preload calls the original and just counts calls.
// This is not active during startup, latency or RSS measurements.
async function cacheProbe(label) {
  const preload = path.join(root, `cache-${label}.cjs`);
  const countFile = path.join(root, `cache-${label}.txt`);
  const enginePath = path.join(root, label, 'server', 'engine.js');
  await fs.writeFile(countFile, '');
  await fs.writeFile(preload, `const fs = require('node:fs'); const { Engine } = require(${JSON.stringify(enginePath)});
const original = Engine.prototype.state;
Engine.prototype.state = function (...args) { fs.appendFileSync(${JSON.stringify(countFile)}, '1'); return original.apply(this, args); };`);
  return service(label, 'cache', async ({ client }) => {
    await client.ensureAuthenticated(credentials);
    let res = await client.raw('/api/state', { headers: { 'Accept-Encoding': 'identity' } });
    assert.equal(res.status, 200);
    const tag = res.headers.get('etag');
    await res.arrayBuffer();
    const count = async () => (await fs.readFile(countFile, 'utf8')).length;
    assert.equal(await count(), 1);
    for (let i = 0; i < 100; i++) {
      res = await client.raw('/api/state', { headers: { 'If-None-Match': tag, 'X-AniRSS-Poll': '1' } });
      assert.equal(res.status, 304);
      assert.equal((await res.arrayBuffer()).byteLength, 0);
    }
    for (let i = 0; i < 20; i++) {
      res = await client.raw('/api/state', { headers: { 'Accept-Encoding': i % 2 ? 'identity' : 'gzip' } });
      assert.equal(res.status, 200);
      await res.arrayBuffer();
    }
    assert.equal(await count(), 1);
    const changed = await client.raw('/api/subs/s_fixture', { method: 'PUT', body: { name: 'Changed fixture' } });
    assert.equal(changed.status, 200);
    await changed.arrayBuffer();
    const stale = await client.raw('/api/state', { headers: { 'If-None-Match': tag } });
    assert.equal(stale.status, 200);
    assert.notEqual(stale.headers.get('etag'), tag);
    assert.equal((await stale.json()).subs[0].name, 'Changed fixture');
    assert.equal(await count(), 2);
    return { initialRebuilds: 1, poll304: 100, cached200: 20, extraRebuildsBeforeMutation: 0, rebuildsAfterMutation: 1 };
  }, { preload });
}

async function performanceBaseline() {
  const durationMs = Number(seconds) * 1000;
  assert(durationMs >= 1000 && Number.isSafeInteger(durationMs));
  console.log(JSON.stringify({ profile: { node: process.version, platform: process.platform, release: os.release(), arch: process.arch, cpus: os.cpus().length, cpu: os.cpus()[0].model, ramMiB: round(os.totalmem() / 1024 / 1024), concurrency: 4, data: '1 disabled subscription, 1010 downloads, 1 fixture log', soakSeconds: Number(seconds) } }));
  const startup = { legacy: [], next: [] };
  for (let i = 0; i < 5; i++) {
    const order = i % 2 ? ['next', 'legacy'] : ['legacy', 'next'];
    for (const label of order) {
      startup[label].push(round(await service(label, `startup-${i}`, ({ startupMs }) => startupMs)));
    }
  }
  const results = {};
  for (const label of ['legacy', 'next']) {
    const cache = await cacheProbe(label);
    console.log(JSON.stringify({ cache: label, ...cache }));
    const measured = await measure(label, durationMs);
    results[label] = { startupSamplesMs: startup[label], startup: summary(startup[label]), cache, ...measured };
    console.log(JSON.stringify({ performance: label, ...results[label] }));
  }
  const { legacy, next } = results;
  console.log(JSON.stringify({ delta: { idleMiB: round(next.idleMiB - legacy.idleMiB), startupMedianMs: round(next.startup.p50Ms - legacy.startup.p50Ms), fullP95Percent: round((next.full.p95Ms / legacy.full.p95Ms - 1) * 100), conditionalP95Percent: round((next.notModified.p95Ms / legacy.notModified.p95Ms - 1) * 100) } }));
}

// Separate steady idle RSS from transient startup footprint and load-dependent working set.
async function steadyIdleBaseline() {
  const waitMs = Number(idleSeconds) * 1000;
  const count = Number(idleSamples);
  assert(Number.isSafeInteger(waitMs) && waitMs >= 1000);
  assert(Number.isSafeInteger(count) && count > 0);
  const samples = { legacy: [], next: [] };
  for (let i = 0; i < count; i++) {
    const order = i % 2 ? ['next', 'legacy'] : ['legacy', 'next'];
    for (const label of order) {
      const name = `steady-idle-${i}`;
      // Prepare administrator once, then measure a fresh process opening initialized data.
      await service(label, name, ({ client }) => client.ensureAuthenticated(credentials));
      const sample = await service(label, name, async ({ child }) => {
        await delay(1000);
        const startupMiB = await rssMiB(child.pid);
        // No requests after this service's health readiness check; no forced GC.
        await delay(Math.max(0, waitMs - 1000));
        return { startupMiB, settledMiB: await rssMiB(child.pid) };
      }, { restart: true });
      samples[label].push(sample);
      console.log(JSON.stringify({ steadyIdleSample: label, ...sample }));
    }
  }
  const medians = Object.fromEntries(Object.entries(samples).map(([label, list]) => [label, {
    startupMedianMiB: quantile(list.map((sample) => sample.startupMiB), 0.5),
    settledMedianMiB: quantile(list.map((sample) => sample.settledMiB), 0.5),
  }]));
  console.log(JSON.stringify({ steadyIdle: { seconds: Number(idleSeconds), samples, medians, startupDeltaMiB: round(medians.next.startupMedianMiB - medians.legacy.startupMedianMiB), settledDeltaMiB: round(medians.next.settledMedianMiB - medians.legacy.settledMedianMiB) } }));
}

function fourRoundMedian(values) {
  assert.equal(values.length, 4);
  const sorted = [...values].sort((a, b) => a - b);
  return round((sorted[1] + sorted[2]) / 2);
}

// Give each status its own fresh process. A preceding 200 burst would warm the
// 304 path. Only authenticate and seed the cache once before the measured wave.
async function firstBurstBaseline() {
  for (const conditional of [false, true]) {
    const status = conditional ? 304 : 200;
    const samples = { legacy: [], next: [] };
    for (let i = 0; i < 4; i++) {
      const order = i % 2 ? ['next', 'legacy'] : ['legacy', 'next'];
      for (const label of order) {
        const run = await service(label, `burst-${status}-${i}`, async ({ client }) => {
          await client.ensureAuthenticated(credentials);
          const seed = await pollState(client);
          assert.equal(seed.status, 200);
          assert(seed.etag);
          return summary(await fixedLoad(client, seed.etag, conditional, 500));
        });
        samples[label].push(run.p95Ms);
        console.log(JSON.stringify({ firstBurstRound: i + 1, status, label, ...run }));
      }
    }
    const legacy = fourRoundMedian(samples.legacy);
    const next = fourRoundMedian(samples.next);
    console.log(JSON.stringify({ firstBurst: status, samples, p95MedianMs: { legacy, next },
      deltaMs: round(next - legacy), deltaPercent: round((next / legacy - 1) * 100) }));
  }
}

// Warm both actual processes equally, then alternate four burst rounds on the same host.
// Only one process receives the measured traffic at a time. Keep-alive, same data and
// concurrency are retained; reverse both version and 200/304 order every second round.
async function warmedLatencyBaseline() {
  const results = { legacy: [], next: [] };
  const setup = async ({ client }) => {
    await client.ensureAuthenticated(credentials);
    const res = await client.raw('/api/state');
    assert.equal(res.status, 200);
    const etag = res.headers.get('etag');
    assert(etag);
    await res.arrayBuffer();
    return { client, etag };
  };
  await service('legacy', 'warmed-latency', async (legacy) => {
    await service('next', 'warmed-latency', async (next) => {
      const instances = { legacy: await setup(legacy), next: await setup(next) };
      for (const label of ['legacy', 'next']) {
        const { client, etag } = instances[label];
        await fixedLoad(client, etag, false, 500);
        await fixedLoad(client, etag, true, 500);
      }
      await delay(10000);
      for (let i = 0; i < 4; i++) {
        const order = i % 2 ? ['next', 'legacy'] : ['legacy', 'next'];
        for (const label of order) {
          const { client, etag } = instances[label];
          const run = {};
          for (const conditional of i % 2 ? [true, false] : [false, true]) {
            run[conditional ? 'notModified' : 'full'] = summary(await fixedLoad(client, etag, conditional, 500));
          }
          results[label].push(run);
          console.log(JSON.stringify({ warmedLatencyRound: i + 1, version: label, ...run }));
        }
      }
    });
  });
  const medians = Object.fromEntries(Object.entries(results).map(([label, runs]) => [label, {
    fullP95Ms: fourRoundMedian(runs.map((run) => run.full.p95Ms)),
    conditionalP95Ms: fourRoundMedian(runs.map((run) => run.notModified.p95Ms)),
  }]));
  console.log(JSON.stringify({ warmedLatency: { rounds: results, medians,
    fullDeltaMs: round(medians.next.fullP95Ms - medians.legacy.fullP95Ms),
    fullDeltaPercent: round((medians.next.fullP95Ms / medians.legacy.fullP95Ms - 1) * 100),
    conditionalDeltaMs: round(medians.next.conditionalP95Ms - medians.legacy.conditionalP95Ms),
    conditionalDeltaPercent: round((medians.next.conditionalP95Ms / medians.legacy.conditionalP95Ms - 1) * 100),
  } }));
}

async function main() {
  assert(root && ['contract', 'performance', 'idle', 'burst', 'latency', 'all'].includes(mode));
  if (mode === 'contract' || mode === 'all') {
    const spec = __dirname === root ? require('./openapi.json') : await require('./openapi').openapi();
    allRoutes = Object.entries(spec.paths).flatMap(([endpoint, methods]) => Object.keys(methods).map((method) => [method.toUpperCase(), endpoint.replace('{id}', 'missing')]));
    await portIsolation();
    await contract();
    const oldExpiry = await expiry('legacy');
    const nextExpiry = await expiry('next');
    assert.deepEqual(nextExpiry, oldExpiry);
    console.log(JSON.stringify({ expiry: nextExpiry }));
  }
  if (mode === 'performance' || mode === 'all') await performanceBaseline();
  if (mode === 'idle') await steadyIdleBaseline();
  if (mode === 'burst') await firstBurstBaseline();
  if (mode === 'latency') await warmedLatencyBaseline();
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
