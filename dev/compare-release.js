'use strict';

// Run real, unpacked entrypoints; only disposable data, loopback and synthetic fixtures.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createServer } = require('node:net');
const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { performance } = require('node:perf_hooks');
const { AuthClient, extractSetCookies } = require('./auth-helper');

const [root] = process.argv.slice(2);
const host = '127.0.0.1';
const credentials = { username: 'comparison-admin', password: 'comparison-only-Aa1!', remember: true };
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(ANIRSS_|QBRSS_|TRIM_|NODE_OPTIONS$)/i.test(key)));
const { openapi } = require('./openapi');
let allRoutes;
const publicRoutes = new Set(['GET /api/health', 'GET /api/auth/status', 'POST /api/auth/setup', 'POST /api/auth/login', 'POST /api/auth/recover', 'POST /api/auth/bypass', 'POST /api/auth/logout']);
const commonHeaders = ['content-type', 'cache-control', 'x-content-type-options', 'referrer-policy', 'vary', 'content-encoding', 'content-security-policy'];
const fixtureEpoch = 1700000000000;

const seed = () => ({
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
  const port = await allocatePort();
  const origin = `http://${host}:${port}`;
  const entry = path.join(root, label, 'server', 'index.js');
  const childEnv = { ...env, ANIRSS_DATA: data, ANIRSS_HOST: host, ANIRSS_PORT: String(port), ...options.env };
  const started = performance.now();
  const child = spawn(process.execPath, [...(options.preload ? ['--require', options.preload] : []), entry], { env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  const closed = once(child, 'close');
  let output = '';
  const collect = (chunk) => { output = (output + chunk).slice(-10000); };
  child.stdout.on('data', collect);
  child.stderr.on('data', collect);
  try {
    let health;
    for (let tries = 0; tries < 400; tries++) {
      if (child.exitCode !== null) throw new Error(`${label} premature exit: ${output}`);
      try {
        health = await fetch(`${origin}/api/health`, { signal: AbortSignal.timeout(500) });
        if (health.ok) { await health.arrayBuffer(); break; }
        await health.arrayBuffer();
      } catch { /* listener is starting */ }
      await delay(10);
    }
    assert(health?.ok, `${label} startup timeout: ${output}`);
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
    return { name, populated: !!cookie, attrs: attrs.map((attr) => attr.replace(/^Max-Age=(\d+)$/i, (_, n) => `Max-Age=${Number(n) >= 2591998 ? '2592000' : n}`)).sort() };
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
      return { ok: body.ok, sub: subsBody({ subs: [body.sub] }).subs[0] };
    });
    const updateSub = await take('update-sub', '/api/subs/s_fixture', { method: 'PUT', body: { name: 'Edited fixture' } }, (body) => {
      assert.equal(body.sub.name, 'Edited fixture');
      assert.equal(typeof body.sub.updatedAt, 'number');
      delete body.sub.updatedAt;
      return { ok: body.ok, sub: subsBody({ subs: [body.sub] }).subs[0] };
    });
    assert.equal(updateSub.status, 200);
    await take('invalid-path', '/api/paths', { method: 'POST', body: { root: 'relative', name: 'fixture' } });
    await take('save-proxy', '/api/proxy', { method: 'PUT', body: { enabled: true, host: '' } }, (body) => proxyBody(body, label));
    await take('base-forbidden', '/api/bases', { method: 'POST', body: {} });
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
    for (const sub of result.restarted.subs) delete sub.updatedAt;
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

async function main() {
  assert(root);
  const spec = await openapi();
  allRoutes = Object.entries(spec.paths).flatMap(([endpoint, methods]) => Object.keys(methods).map((method) => [method.toUpperCase(), endpoint.replace('{id}', 'missing')]));
  await contract();
  const oldExpiry = await expiry('legacy');
  const nextExpiry = await expiry('next');
  assert.deepEqual(nextExpiry, oldExpiry);
  console.log(JSON.stringify({ expiry: nextExpiry }));
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
