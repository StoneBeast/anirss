'use strict';

// Run in a trusted Next FPK's unpacked app directory as a non-root POSIX user.
// No lifecycle script, installed package, production data or real downloader is used.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const entry = path.resolve('server/index.js');
const gateway = '/app/anirss-next';
const host = 'isolated-fnos.invalid';
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(ANIRSS_|QBRSS_|TRIM_|NODE_OPTIONS$)/i.test(key)));
const password = () => `${randomUUID()}-Aa1!`;

class SocketSession {
  constructor(socketPath) {
    this.socketPath = socketPath;
    this.cookies = new Map();
    this.csrf = '';
  }

  request(endpoint, { method = 'GET', body, expected = 200, timeout = 10000 } = {}) {
    return new Promise((resolve, reject) => {
      const encoded = body === undefined ? undefined : JSON.stringify(body);
      const headers = {
        Host: host,
        'X-Forwarded-Proto': 'https',
        'X-Forwarded-For': '192.0.2.2',
        Origin: `https://${host}`,
        'Sec-Fetch-Site': 'same-origin',
        Cookie: [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; '),
        ...(this.csrf ? { 'X-CSRF-Token': this.csrf } : {}),
        ...(encoded === undefined ? {} : { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(encoded) }),
      };
      const req = http.request({ socketPath: this.socketPath, path: `${gateway}${endpoint}`, method, headers, agent: false }, (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (chunk) => {
          size += chunk.length;
          if (size > 16 * 1024 * 1024) res.destroy(new Error('response too large'));
          else chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () => {
          try {
            for (const cookie of res.headers['set-cookie'] || []) {
              const [pair, ...attrs] = cookie.split(';').map((part) => part.trim());
              const at = pair.indexOf('=');
              const name = pair.slice(0, at);
              const value = pair.slice(at + 1);
              assert.match(name, /^anirss_next_(sid|csrf|bypass_paused)$/);
              assert(attrs.includes(`Path=${gateway}/`));
              assert(attrs.includes('HttpOnly') && attrs.includes('SameSite=Lax') && attrs.includes('Secure'));
              if (value) this.cookies.set(name, value);
              else this.cookies.delete(name);
            }
            const output = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            if (output.csrfToken) this.csrf = output.csrfToken;
            assert((Array.isArray(expected) ? expected : [expected]).includes(res.statusCode),
              `${method} ${endpoint}: HTTP ${res.statusCode} (${output.code || ''})`);
            resolve({ status: res.statusCode, output });
          } catch (error) { reject(error); }
        });
      });
      req.on('error', reject);
      req.setTimeout(timeout, () => req.destroy(new Error(`${endpoint} timeout`)));
      req.end(encoded);
    });
  }

  async api(endpoint, options) {
    return (await this.request(endpoint, options)).output;
  }

  async login(username, password, expected = 200) {
    await this.api('/api/auth/status');
    return this.api('/api/auth/login', { method: 'POST', body: { username, password, remember: true }, expected });
  }
}

async function withService(root, callback) {
  const data = path.join(root, 'data');
  const socket = path.join(data, 'app.sock');
  const admin = path.join(data, 'reset.sock');
  const allowed = path.join(root, 'allowed');
  const blocked = path.join(root, 'blocked');
  const child = spawn(process.execPath, [entry], {
    env: { ...env, ANIRSS_DATA: data, ANIRSS_SOCKET: socket, ANIRSS_PORT: '0',
      ANIRSS_PASSWORD_SOCKET: admin, TRIM_SERVICE_PORT: '0', TRIM_APPNAME: 'anirss-next',
      TRIM_DATA_ACCESSIBLE_PATHS: [allowed, blocked, path.join(root, 'missing')].join(path.delimiter) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const closed = once(child, 'close');
  let pending = '';
  let announced = false;
  child.stdout.on('data', (chunk) => {
    pending += chunk.toString();
    const lines = pending.split(/\r?\n/);
    pending = lines.pop();
    if (lines.includes(`[anirss] listening on ${socket}`)) announced = true;
  });
  // Drain stderr without emitting synthetic credentials into logs.
  child.stderr.resume();
  const session = new SocketSession(socket);
  try {
    for (let i = 0; i < 200 && !announced; i++) {
      assert(child.exitCode === null && child.signalCode === null, 'isolated entrypoint exited before ready');
      await delay(25);
    }
    assert(announced, 'isolated socket startup timeout');
    assert.equal((await fs.stat(socket)).mode & 0o777, 0o660);
    assert.equal((await fs.stat(admin)).mode & 0o777, 0o600);
    const health = await session.api('/api/health');
    assert(health.ok && health.app === 'anirss-next' && health.socket && health.port === null);
    return await callback({ session, data, allowed, blocked, socket });
  } finally {
    child.kill('SIGTERM');
    const timer = setTimeout(() => child.kill('SIGKILL'), 6000);
    try {
      assert.deepEqual(await closed, [0, null]);
      for (const socketPath of [socket, admin]) await assert.rejects(fs.stat(socketPath), { code: 'ENOENT' });
    } finally { clearTimeout(timer); }
  }
}

async function main() {
  assert(process.platform !== 'win32' && process.getuid() !== 0, 'a non-root POSIX account is required for directory permission tests');
  assert.equal(require(path.resolve('server/util.js')).APP_NAME, 'anirss-next', 'must be actual unpacked Next package');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'anirss-fnos-'));
  const data = path.join(root, 'data');
  const allowed = path.join(root, 'allowed');
  const library = path.join(allowed, 'library');
  const readonly = path.join(allowed, 'readonly');
  const blocked = path.join(root, 'blocked');
  const outside = path.join(root, 'outside');
  const escape = path.join(allowed, 'escape');
  const username = 'isolated-fnos';
  const originalPassword = password();
  const recoveredPassword = password();
  const qbPassword = password();
  const proxyPassword = password();
  let mockContacts = 0;
  const mock = http.createServer((_req, res) => { mockContacts++; res.writeHead(404); res.end(); });
  try {
    await fs.mkdir(data, { mode: 0o700 });
    // Never run legacy data discovery even if the release identity changes later.
    await fs.writeFile(path.join(data, 'config.json'), JSON.stringify({ qb: { baseUrl: '', username: '', password: '' }, subs: [], extras: [] }), { mode: 0o600 });
    for (const dir of [allowed, library, readonly, blocked, outside]) await fs.mkdir(dir, { mode: 0o700 });
    await fs.symlink(outside, escape);
    await fs.chmod(readonly, 0o500);
    await fs.chmod(blocked, 0o000);
    mock.listen(0, '127.0.0.1');
    await once(mock, 'listening');
    const port = mock.address().port;
    let active, savedId, code;
    await withService(root, async ({ session, socket }) => {
      const status = await session.api('/api/auth/status');
      assert.equal(status.initialized, false);
      assert.equal((await session.api('/api/state', { expected: 401 })).code, 'AUTH_SETUP_REQUIRED');
      const setup = await session.api('/api/auth/setup', { method: 'POST', expected: 201, body: { username, password: originalPassword } });
      assert(setup.ok && setup.security.canGenerateRecoveryCodeWithoutPassword);
      assert.deepEqual((await session.api('/api/subs')).subs, []);
      assert.deepEqual((await session.api('/api/extras')).extras, []);
      const rootList = await session.api('/api/media-library/directories', { method: 'POST', body: { path: '' } });
      assert(rootList.authorized);
      assert.deepEqual(rootList.directories.map((item) => item.path), [allowed]);
      const childList = await session.api('/api/media-library/directories', { method: 'POST', body: { path: allowed } });
      assert.equal(childList.parent, '');
      assert(childList.directories.some((item) => item.path === library));
      assert(!childList.directories.some((item) => item.path === escape));
      for (const target of [outside, escape, blocked]) {
        await session.api('/api/media-library/directories', { method: 'POST', body: { path: target }, expected: 400 });
      }
      const probe = async (target) => (await session.api(`/api/hardlink/probe?path=${encodeURIComponent(target)}`)).probe;
      assert.equal((await probe(library)).writable, true);
      assert.equal((await probe(readonly)).writable, false);
      const created = await session.api('/api/paths', { method: 'POST', expected: 201, body: { name: 'Isolated library', root: library } });
      savedId = created.path.id;
      assert.equal(created.path.root, library);
      assert.equal((await session.api('/api/paths/default-download', { method: 'PUT', body: { libraryId: savedId } })).libraryId, savedId);
      const q = await session.api('/api/qb/config', { method: 'PUT', body: { baseUrl: `http://127.0.0.1:${port}`, username: 'synthetic', password: qbPassword } });
      const p = await session.api('/api/proxy', { method: 'PUT', body: { enabled: false, type: 'http', host: '127.0.0.1', port, username: 'synthetic', password: proxyPassword } });
      assert(q.qb.hasPassword && p.proxy.hasPassword);
      for (const value of [q, p, await session.api('/api/state'), await session.api('/api/export')]) {
        const json = JSON.stringify(value);
        assert(!json.includes(qbPassword) && !json.includes(proxyPassword), 'credentials must not appear in public response or export');
      }
      const recovery = await session.api('/api/auth/recovery-code', { method: 'POST', body: { currentPassword: originalPassword } });
      assert.equal(typeof recovery.recoveryCode, 'string');
      code = recovery.recoveryCode;
      assert(code.replaceAll('-', '').length === 32);
      const anonymous = new SocketSession(socket);
      await anonymous.api('/api/auth/status');
      const badCode = await anonymous.api('/api/auth/recover', { method: 'POST', expected: 401, body: { recoveryCode: '00000000000000000000000000000000', newPassword: recoveredPassword } });
      assert.equal(badCode.code, 'INVALID_RECOVERY_CODE');
      const reset = await anonymous.api('/api/auth/recover', { method: 'POST', body: { recoveryCode: code, newPassword: recoveredPassword } });
      assert.equal(reset.ok, true);
      await session.api('/api/state', { expected: 401 });
      await anonymous.api('/api/auth/status');
      const reused = await anonymous.api('/api/auth/recover', { method: 'POST', expected: 401, body: { recoveryCode: code, newPassword: originalPassword } });
      assert.equal(reused.code, 'INVALID_RECOVERY_CODE');
      await anonymous.login(username, originalPassword, 401);
      await anonymous.login(username, recoveredPassword);
      active = anonymous;
      assert.equal((await active.api('/api/auth/security')).security.hasRecoveryCode, false);
    });
    // Clean POSIX shutdown flushes all real persisted state. Only synthetic data is inspected.
    const config = await fs.readFile(path.join(data, 'config.json'), 'utf8');
    for (const secret of [originalPassword, recoveredPassword, qbPassword, proxyPassword, code]) {
      assert(!config.includes(secret), 'plaintext secret found in config');
    }
    assert.equal((await fs.stat(path.join(data, '.secret.key'))).mode & 0o777, 0o600);
    const { SecretManager } = require(path.resolve('server/secret.js'));
    const loaded = new SecretManager(data, { env: {} }).loadFromConfig(JSON.parse(config));
    assert(loaded.qbPassword === qbPassword && loaded.proxyPassword === proxyPassword, 'encrypted config failed local recovery');
    await withService(root, async ({ socket }) => {
      active.socketPath = socket;
      const status = await active.api('/api/auth/status');
      assert(status.authenticated && status.username === username);
      const state = await active.api('/api/state');
      assert(state.qb.hasPassword && state.proxy.hasPassword);
      assert.deepEqual(state.subs, []);
      assert.deepEqual(state.extras, []);
      const paths = await active.api('/api/paths');
      assert(paths.paths.some((item) => item.id === savedId && item.root === library && item.isDefault));
      assert.equal(mockContacts, 0, 'unexpected downloader/proxy traffic without tasks');
      await active.api('/api/auth/logout', { method: 'POST' });
      await active.api('/api/state', { expected: 401 });
    });
    console.log('PASS fnOS isolated: directory grants and symlink escape, writable probe, credential encryption/0600 key and public redaction, one-time recovery and session revocation, restart, empty task lists and zero mock downloader/proxy requests');
  } finally {
    if (mock.listening) await new Promise((resolve, reject) => mock.close((error) => error ? reject(error) : resolve()));
    await fs.chmod(blocked, 0o700).catch(() => {});
    await fs.chmod(readonly, 0o700).catch(() => {});
    await fs.rm(root, { recursive: true, force: true });
  }
}

if (require.main === module) main().catch((error) => { console.error(error.stack); process.exitCode = 1; });

module.exports = { withService };
