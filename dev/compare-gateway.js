'use strict';

// POSIX actual-entrypoint comparison via isolated Unix gateway sockets; no live fnOS services.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const http = require('node:http');
const { setTimeout: delay } = require('node:timers/promises');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const root = path.resolve(process.argv[2]);
const host = 'gateway.invalid';
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(ANIRSS_|QBRSS_|TRIM_|NODE_OPTIONS$)/i.test(key)));
const credentials = { username: 'gateway-test', password: 'synthetic-only-Aa1!', remember: false };

async function run(label, spec) {
  const app = label === 'next' ? 'anirss-next' : 'anirss';
  const prefix = `/app/${app}`;
  const data = path.join(root, `gateway-${label}`);
  await fs.mkdir(data, { mode: 0o700 });
  // Explicit config prevents v1.16.2's legacy-data migration from reading a real qbrss installation.
  await fs.writeFile(path.join(data, 'config.json'), JSON.stringify({ subs: [] }));
  const socketPath = path.join(data, 'app.sock');
  const adminSocket = path.join(data, 'reset.sock');
  const child = spawn(process.execPath, [path.join(root, label, 'server/index.js')], {
    env: { ...env, ANIRSS_DATA: data, ANIRSS_SOCKET: socketPath, ANIRSS_PASSWORD_SOCKET: adminSocket, ANIRSS_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output = (output + chunk).slice(-10000); });
  const cookies = new Map();
  let csrf = '';
  const request = (endpoint, options = {}) => new Promise((resolve, reject) => {
    const method = options.method || 'GET';
    const body = options.body === undefined ? undefined : JSON.stringify(options.body);
    const headers = {
      Host: host, 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '192.0.2.1',
      Origin: `https://${host}`, 'Sec-Fetch-Site': 'same-origin',
      ...(!options.anonymous ? { Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : {}),
      ...(!options.noCsrf && csrf ? { 'X-CSRF-Token': csrf } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
      ...options.headers,
    };
    const req = http.request({ socketPath, method, path: options.stripped ? endpoint : `${prefix}${endpoint}`, headers, agent: false }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('error', reject);
      res.on('end', () => {
        try {
          let bytes = Buffer.concat(chunks);
          if (res.headers['content-encoding'] === 'gzip') bytes = gunzipSync(bytes);
          const cookieAttrs = (res.headers['set-cookie'] || []).map((raw) => {
            const [pair, ...attrs] = raw.split(';').map((part) => part.trim());
            const eq = pair.indexOf('=');
            const name = pair.slice(0, eq);
            const value = pair.slice(eq + 1);
            if (value) cookies.set(name, value);
            else cookies.delete(name);
            assert(attrs.includes(`Path=${prefix}/`));
            assert(attrs.includes('Secure'));
            assert(attrs.includes('HttpOnly'));
            assert(attrs.includes('SameSite=Lax'));
            const normalized = name.replace(/^anirss_next_/, 'anirss_');
            assert.match(normalized, /^anirss_(sid|csrf|bypass_paused)$/);
            return { name: normalized, present: !!value, attrs: attrs.map((attr) => attr.replace(`Path=${prefix}/`, 'Path=<gateway>/')).sort() };
          }).sort((a, b) => a.name.localeCompare(b.name));
          const json = bytes.length ? JSON.parse(bytes.toString()) : null;
          if (json?.csrfToken) {
            assert(typeof json.csrfToken === 'string' && json.csrfToken.length > 20);
            csrf = json.csrfToken;
            json.csrfToken = '<token>';
          }
          const relevant = ['content-type', 'cache-control', 'x-content-type-options', 'referrer-policy', 'vary', 'content-encoding'];
          resolve({ status: res.statusCode, body: json, cookieAttrs, etag: res.headers.etag, headers: Object.fromEntries(relevant.map((key) => [key, res.headers[key] || null])) });
        } catch (error) { reject(error); }
      });
    });
    req.on('error', reject);
    req.setTimeout(2000, () => req.destroy(new Error('socket request timeout')));
    req.end(body);
  });
  const results = {};
  async function take(name, endpoint, options, expected) {
    const result = await request(endpoint, options);
    assert.equal(result.status, expected, name);
    const etag = result.etag;
    delete result.etag;
    results[name] = result;
    return etag;
  }
  try {
    for (let i = 0; i < 200; i++) {
      if (child.exitCode !== null) throw new Error(`${label} premature exit: ${output}`);
      const stat = await fs.stat(socketPath).catch(() => null);
      if (stat?.isSocket() && (stat.mode & 0o777) === 0o660) break;
      await delay(25);
    }
    assert.equal((await fs.stat(socketPath)).mode & 0o777, 0o660);
    assert.equal((await fs.stat(adminSocket)).mode & 0o777, 0o600);
    const health = await request('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.app, app);
    assert.equal(health.body.socket, true);
    assert.equal(health.body.port, null);
    const stripped = await request('/api/health', { stripped: true });
    assert.equal(stripped.status, 200);
    assert.equal(stripped.body.app, app);
    const publicRoutes = new Set(['GET /api/health', 'GET /api/auth/status', 'POST /api/auth/setup', 'POST /api/auth/login', 'POST /api/auth/recover', 'POST /api/auth/bypass', 'POST /api/auth/logout']);
    const routes = Object.entries(spec.paths).flatMap(([endpoint, methods]) => Object.keys(methods).map((method) => [method.toUpperCase(), endpoint.replace('{id}', 'missing')]));
    for (const [method, endpoint] of routes) {
      if (publicRoutes.has(`${method} ${endpoint}`)) continue;
      await take(`anonymous ${method} ${endpoint}`, endpoint, { method, anonymous: true, noCsrf: true }, 401);
    }
    await take('pre-CSRF status', '/api/auth/status', { stripped: true }, 200);
    await take('setup', '/api/auth/setup', { method: 'POST', body: credentials }, 201);
    for (const [method, endpoint] of routes) {
      if (method === 'GET' || publicRoutes.has(`${method} ${endpoint}`)) continue;
      await take(`missing CSRF ${method} ${endpoint}`, endpoint, { method, noCsrf: true }, 403);
    }
    await take('cross-origin', '/api/paths', { method: 'POST', body: {}, headers: { Origin: 'https://elsewhere.invalid' } }, 403);
    await take('authenticated stripped', '/api/subs', { stripped: true }, 200);
    const state = await request('/api/state', { headers: { 'Accept-Encoding': 'gzip' } });
    assert.equal(state.status, 200);
    assert(state.etag && state.headers['content-encoding'] === 'gzip');
    const etag = await take('conditional state', '/api/state', { headers: { 'If-None-Match': state.etag, 'X-AniRSS-Poll': '1' }, stripped: true }, 304);
    assert.equal(etag, state.etag);
    await take('logout', '/api/auth/logout', { method: 'POST' }, 200);
    await take('post-logout', '/api/subs', {}, 401);
  } finally {
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 6000);
    try {
      assert.deepEqual(await closed, [0, null], output);
      for (const socket of [socketPath, adminSocket]) await assert.rejects(fs.stat(socket), { code: 'ENOENT' });
    } finally { clearTimeout(timer); }
  }
  return results;
}

async function main() {
  assert(process.platform !== 'win32');
  const spec = __dirname === root ? require('./openapi.json') : await require('./openapi').openapi();
  const old = await run('legacy', spec);
  const next = await run('next', spec);
  assert.deepEqual(next, old);
  console.log(JSON.stringify({ gatewaySocket: { comparisons: Object.keys(old).length, bothPrefixForms: true, secureCookies: true, gatewayMode: '0660', resetMode: '0600', cleanShutdown: true } }));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
