'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function checkHeaders(response) {
  assert.strictEqual(response.headers.get('cache-control'), 'no-store');
  assert.strictEqual(response.headers.get('referrer-policy'), 'no-referrer');
  assert.strictEqual(response.headers.get('x-content-type-options'), 'nosniff');
}

async function verify() {
  assert.throws(() => require.resolve('fastify'), { code: 'MODULE_NOT_FOUND' });
  const { createApp } = require('./api.bundle.js');
  let state = 'corrupt';
  let reads = 0;
  const logs = Array.from({ length: 230 }, (_, i) => ({ message: String(i) }));
  const api = createApp({
    app: 'anirss-next', version: 'test', socket: false, port: 0,
    resolveContext: (req) => req.url,
    auth: {
      isCorrupt: () => state === 'corrupt',
      corruptMessage: () => 'unavailable',
      isInitialized: () => state !== 'setup',
      authenticateRequest(req, ctx, { isPoll }) {
        assert.strictEqual(ctx, req.url);
        assert.strictEqual(isPoll, state === 'active' && req.method === 'GET' && ctx === '/api/logs');
        return { ok: true, session: state === 'active' ? {} : null };
      },
    },
    readLogs() {
      reads++;
      return logs;
    },
  });
  try {
    const base = await api.listen({ host: '127.0.0.1', port: 0 });
    const health = await fetch(`${base}/api/health?probe=1`);
    assert.strictEqual(health.status, 200);
    checkHeaders(health);
    const { uptime, ...identity } = await health.json();
    assert.ok(Number.isInteger(uptime) && uptime >= 0);
    assert.deepStrictEqual(identity, { ok: true, app: 'anirss-next', version: 'test', socket: false, port: null });
    for (const [mode, status, code] of [
      ['corrupt', 503, 'AUTH_CORRUPT'],
      ['setup', 401, 'AUTH_SETUP_REQUIRED'],
      ['anonymous', 401, 'AUTH_REQUIRED'],
    ]) {
      state = mode;
      const res = await fetch(`${base}/api/logs`);
      assert.strictEqual(res.status, status);
      checkHeaders(res);
      assert.strictEqual((await res.json()).code, code);
    }
    assert.strictEqual(reads, 0);
    assert.strictEqual((await fetch(`${base}/api/logs/`)).status, 401);
    assert.strictEqual((await fetch(`${base}/api/health`, { method: 'HEAD' })).status, 401);
    state = 'active';
    for (const route of ['/api/logs', '/api/health']) {
      const head = await fetch(`${base}${route}`, { method: 'HEAD' });
      assert.strictEqual(head.status, 404);
      checkHeaders(head);
      const trailing = await fetch(`${base}${route}/`);
      assert.strictEqual(trailing.status, 404);
      checkHeaders(trailing);
      assert.strictEqual((await trailing.json()).code, 'API_NOT_FOUND');
    }
    assert.strictEqual(reads, 0);
    const res = await fetch(`${base}/api/logs`, { headers: { 'x-anirss-poll': '1' } });
    assert.strictEqual(res.status, 200);
    checkHeaders(res);
    assert.deepStrictEqual(await res.json(), { logs: logs.slice(0, 200) });
    assert.strictEqual(reads, 1);
  } finally {
    await api.close();
  }
}

async function verifySessions() {
  const { createApp } = require('./api.bundle.js');
  const { AuthManager, COOKIE_SESSION } = require('./server/auth');
  const { Store } = require('./server/store');
  const { APP_NAME, APP_VERSION } = require('./server/util');
  const store = new Store(path.join(__dirname, 'data', 'config.json'), { secret: { env: {} } });
  const auth = new AuthManager(store, { envTrustedProxies: '', externalOrigin: '' });
  let reads = 0;
  const api = createApp({
    app: APP_NAME, version: APP_VERSION, socket: false, port: null,
    auth,
    resolveContext: (req) => auth.resolveContext(req, { isSocketGateway: false, gatewayPrefix: '' }),
    readLogs() {
      reads++;
      return store.data.logs;
    },
  });
  try {
    const base = await api.listen({ host: '127.0.0.1', port: 0 });
    const logs = (headers) => fetch(`${base}/api/logs`, { headers });
    async function denied(headers, code = 'AUTH_REQUIRED') {
      const before = reads;
      const res = await logs(headers);
      assert.strictEqual(res.status, 401);
      assert.strictEqual((await res.json()).code, code);
      assert.strictEqual(reads, before);
    }
    await denied({}, 'AUTH_SETUP_REQUIRED');
    const password = require('node:crypto').randomBytes(24).toString('hex');
    const { rawToken, record } = await auth.setup({ password }, { clientIp: '127.0.0.1' });
    await denied({});
    const headers = { Cookie: `${COOKIE_SESSION}=${rawToken}` };
    record.lastActiveAt -= 60000;
    const previous = record.lastActiveAt;
    const poll = await logs({ ...headers, 'x-anirss-poll': '1' });
    assert.strictEqual(poll.status, 200);
    assert.deepStrictEqual(await poll.json(), { logs: store.data.logs });
    assert.strictEqual(record.lastActiveAt, previous);
    assert.strictEqual((await logs(headers)).status, 200);
    assert.ok(record.lastActiveAt > previous);
    assert.strictEqual(reads, 2);
    record.lastActiveAt = Date.now() - record.idleMs;
    await denied(headers);
    assert.ok(!auth.sessions.has(record.idHash));
    const second = auth.createSession();
    second.record.expiresAt = Date.now();
    await denied({ Cookie: `${COOKIE_SESSION}=${second.rawToken}` });
    assert.ok(!auth.sessions.has(second.record.idHash));
  } finally {
    await api.close();
    auth.flushSessions();
    store.flush();
  }
}

function buildAndTest() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-pilot-'));
  try {
    const result = require('esbuild').buildSync({
      entryPoints: ['server/pilot/api.ts'],
      write: false,
      bundle: true,
      platform: 'node',
      target: 'node24',
      format: 'cjs',
    });
    fs.writeFileSync(path.join(cwd, 'api.bundle.js'), result.outputFiles[0].contents);
    fs.cpSync('app/server', path.join(cwd, 'server'), { recursive: true });
    fs.copyFileSync(__filename, path.join(cwd, 'verify.js'));
    execFileSync(process.execPath, ['--no-global-search-paths', 'verify.js', '--verify'], {
      cwd, stdio: 'inherit', env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
    });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

if (process.argv.includes('--verify')) {
  verify().then(verifySessions).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
} else {
  buildAndTest();
}
