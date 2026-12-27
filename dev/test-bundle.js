'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, execFileSync } = require('node:child_process');

function checkHeaders(response) {
  assert.strictEqual(response.headers.get('cache-control'), 'no-store');
  assert.strictEqual(response.headers.get('referrer-policy'), 'no-referrer');
  assert.strictEqual(response.headers.get('x-content-type-options'), 'nosniff');
}

async function verifyResponseCoverage() {
  const { createApp } = require('./api.bundle.js');
  const host = { routes: new Set(), idRoutes: new Set(), requests: new WeakMap() };
  const created = new Set(['/api/auth/setup', '/api/bases', '/api/paths', '/api/subs', '/api/extras', '/api/extras/upload']);
  const preCsrf = new Set(['/api/auth/setup', '/api/auth/login', '/api/auth/bypass', '/api/auth/recover']);
  const observed = new Map();
  // 只检查路由注册，不执行业务写入。受保护接口走未初始化门禁。
  const api = createApp({
    app: 'anirss-next', version: 'test', socket: false, port: null,
    resolveContext: () => ({}),
    auth: {
      isCorrupt: () => false,
      isInitialized: () => false,
      statusPayload: () => ({
        body: {
          corrupt: false, initialized: false, authenticated: false, username: 'admin', csrfToken: 'test',
          bypassEligible: false, bypassPaused: false, currentClientIp: '127.0.0.1',
        }, setCookies: [],
      }),
      verifyWriteRequest() { throw Object.assign(new Error('denied'), { status: 403 }); },
    },
  }, host);
  api.addHook('onSend', async (request, reply, payload) => {
    const path = request.routeOptions.url;
    const code = request.method === 'POST' && created.has(path) ? 201 : path === '/api/check-all' ? 202 : 200;
    observed.set(`${request.method} ${path}`, reply.getSerializationFunction(code));
    return payload;
  });
  try {
    await api.ready();
    // A missing build-time entry must fail closed, never compile on demand or leak raw fields.
    assert.throws(() => api.serializerCompiler({
      method: 'GET', url: '/api/health', httpStatus: '200',
      schema: { type: 'object', properties: { missingFixture: { type: 'boolean' } } },
    }), /Missing response serializer: GET \/api\/health 200/);
    const routes = [...host.routes, ...host.idRoutes];
    assert.equal(routes.length, 76);
    for (const route of routes) {
      const [method, path] = route.split(' ');
      const result = await api.inject({ method, url: path.replace(':id', 'fixture') });
      const isPublic = path === '/api/health' || path === '/api/auth/status';
      assert.equal(result.statusCode, isPublic ? 200 : preCsrf.has(path) ? 403 : 401, route);
      assert.equal(typeof observed.get(route), 'function', route);
    }
  } finally {
    await api.close();
  }
}

async function verifyInjection() {
  const { createApp } = require('./api.bundle.js');
  const { createStateCache } = require('./server/state-cache');
  const { gunzipSync } = require('node:zlib');
  let revision = 1;
  let builds = 0;
  const calls = [];
  const session = { type: 'admin', csrfToken: 'test' };
  const api = createApp({
    app: 'anirss-next', version: 'test', socket: false, port: null,
    resolveContext: (_req, source) => source,
    auth: {
      isCorrupt: () => false,
      isInitialized: () => true,
      authenticateRequest(req, source, { isPoll }) {
        assert.deepEqual(source, { isSocketGateway: false, gatewayPrefix: '' });
        calls.push(isPoll ? 'poll' : 'auth');
        return req.headers.cookie ? { ok: true, session } : { ok: false };
      },
      verifyWriteRequest(req, _source, options) {
        assert.equal(options.session, session);
        calls.push('csrf');
        if (req.headers['x-csrf-token'] !== session.csrfToken) {
          throw Object.assign(new Error('denied'), { status: 403, code: 'CSRF' });
        }
      },
    },
    readState: createStateCache({
      stateEtag: () => JSON.stringify(String(revision)),
      state() {
        builds++;
        if (revision === 2) throw new Error('private state details');
        return { revision };
      },
    }),
    readLogs() { calls.push('logs'); return []; },
    findPath(id) { calls.push('find'); return { id }; },
    deletePath(item) { calls.push(`delete:${item.id}`); },
    requireCustomBases() { calls.push('custom'); },
    findBase(id) { calls.push('find'); return { id }; },
    deleteBase(item) { calls.push(`delete:${item.id}`); },
    findSub(id) { calls.push('find'); return { id }; },
    deleteSub(id) { calls.push(`delete:${id}`); },
    readJson() { calls.push('parse'); throw new Error('unexpected body'); },
  });
  const headers = { cookie: 'test=1' };
  try {
    assert.equal((await api.inject('/api/health')).statusCode, 200);
    assert.deepEqual(calls, []);
    for (const url of ['/api/logs', '/api/logs/', '/api/unknown']) {
      const result = await api.inject(url);
      assert.equal(result.statusCode, 401);
      assert.equal(result.json().code, 'AUTH_REQUIRED');
      assert.deepEqual(calls.splice(0), ['auth']);
    }
    const poll = await api.inject({ url: '/api/logs', headers: { ...headers, 'x-anirss-poll': '1' } });
    assert.deepEqual(poll.json(), { logs: [] });
    assert.deepEqual(calls.splice(0), ['poll', 'logs']);
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const url = method === 'POST' ? '/api/paths' : '/api/paths/a';
      const denied = await api.inject({
        method, url, headers: { ...headers, 'content-type': 'application/json' }, payload: '{',
      });
      assert.equal(denied.statusCode, 403);
      assert.equal(denied.json().code, 'CSRF');
      assert.deepEqual(calls.splice(0), ['auth', 'csrf']);
    }
    for (const resource of ['paths', 'bases', 'subs']) {
      const deleted = await api.inject({
        method: 'DELETE', url: `/api/${resource}/a`, headers: { ...headers, 'x-csrf-token': session.csrfToken },
      });
      assert.equal(deleted.statusCode, 200);
      assert.deepEqual(deleted.json(), { ok: true });
      const checks = resource === 'bases' ? ['custom', 'find'] : ['find'];
      assert.deepEqual(calls.splice(0), ['auth', 'csrf', ...checks, 'delete:a']);
    }

    const state = (extra = {}) => api.inject({ url: '/api/state', headers: { ...headers, ...extra } });
    const plain = await state();
    assert.equal(plain.statusCode, 200);
    assert.equal(plain.headers.etag, '"1"');
    assert.equal(plain.headers['content-encoding'], undefined);
    assert.deepEqual(plain.json(), { revision: 1 });
    const compressed = await state({ 'accept-encoding': 'br, gzip' });
    assert.equal(compressed.statusCode, 200);
    assert.equal(compressed.headers['content-encoding'], 'gzip');
    assert.equal(compressed.headers.etag, plain.headers.etag);
    assert.deepEqual(gunzipSync(compressed.rawPayload), plain.rawPayload);
    const conditional = { 'if-none-match': plain.headers.etag, 'accept-encoding': 'gzip' };
    const anonymous = await api.inject({ url: '/api/state', headers: conditional });
    assert.equal(anonymous.statusCode, 401);
    assert.equal(anonymous.json().code, 'AUTH_REQUIRED');
    assert.equal(anonymous.headers.etag, undefined);
    const cached = await state(conditional);
    assert.equal(cached.statusCode, 304);
    assert.equal(cached.headers.etag, plain.headers.etag);
    for (const response of [plain, compressed, cached]) {
      assert.equal(response.headers.vary, 'Accept-Encoding');
    }
    assert.equal(cached.rawPayload.length, 0);
    assert.equal(cached.headers['content-encoding'], undefined);
    assert.equal(builds, 1);

    revision++;
    const failed = await state(conditional);
    assert.equal(failed.statusCode, 500);
    assert.deepEqual(failed.json(), { error: '服务器内部错误', code: 'INTERNAL' });
    assert.equal(failed.headers.etag, undefined);
    assert.equal(failed.headers['content-encoding'], undefined);
    revision++;
    const recovered = await state(conditional);
    assert.equal(recovered.statusCode, 200);
    assert.equal(recovered.headers.etag, '"3"');
    assert.deepEqual(JSON.parse(gunzipSync(recovered.rawPayload).toString()), { revision: 3 });
    assert.equal(builds, 3);
  } finally {
    await api.close();
  }
}

async function verifyAccountResponses() {
  const { createApp } = require('./api.bundle.js');
  const session = { type: 'bypass', csrfToken: 'test' };
  const security = {
    username: 'admin', initialized: true, activeSessions: 1, hasRecoveryCode: false,
    recoveryCodeMask: '', recoveryCodePrompt: true, canGenerateRecoveryCodeWithoutPassword: false,
    bypass: { enabled: true, allowlist: ['127.0.0.1'] }, trustedProxies: [], envTrustedProxies: [],
    currentClientIp: '127.0.0.1', currentPeerIp: '127.0.0.1', viaTrustedProxy: false,
  };
  const login = { username: 'admin', rawToken: 'fixture', record: { ...session, type: 'password' } };
  const corrupt = { corrupt: true, initialized: true, authenticated: false, error: 'unavailable' };
  const cookies = ['session=; Max-Age=0', 'paused=1'];
  let recovery;
  const api = createApp({
    resolveContext: () => ({}),
    readJson: require('./server/json-body').readJson,
    auth: {
      isCorrupt: () => false,
      isInitialized: () => true,
      authenticateRequest: () => ({ ok: true, session, idHash: 'id' }),
      verifyWriteRequest(req, _ctx, options) {
        const pre = ['/recover', '/setup', '/bypass'].some((suffix) => req.url.endsWith(suffix));
        assert.deepEqual(options, pre ? { requirePreCsrf: true } : { session });
      },
      statusPayload: () => ({ body: corrupt, setCookies: [] }),
      setup: async () => login,
      bypassLogin: () => ({ ...login, record: session }),
      changePassword: async () => login,
      sessionCookieHeader: () => 'session=test',
      publicSecurity: () => security,
      updateSecuritySettings: async () => security,
      generateRecoveryCode: async () => 'fixture',
      revokeAllSessions: async () => ({ revoked: 1 }),
      async recoverPassword(body) { recovery = body; },
      logout: () => ({ pauseBypass: true }),
      clearSessionCookieHeader: () => cookies[0],
      bypassPausedCookieHeader: () => cookies[1],
    },
  });
  try {
    const identity = { ok: true, username: 'admin', csrfToken: 'test', sessionType: 'password', security };
    for (const [method, action, status, expected] of [
      ['GET', 'status', 200, corrupt],
      ['POST', 'setup', 201, identity],
      ['POST', 'bypass', 200, { ok: true, username: 'admin', csrfToken: 'test', sessionType: 'bypass' }],
      ['PUT', 'password', 200, identity],
      ['GET', 'security', 200, { ok: true, security }],
      ['PUT', 'security', 200, { ok: true, security }],
      ['POST', 'recovery-code', 200, { ok: true, recoveryCode: 'fixture', security }],
      ['POST', 'logout-all', 200, { ok: true, revoked: 1 }],
    ]) {
      const result = await api.inject({ method, url: `/api/auth/${action}` });
      assert.equal(result.statusCode, status, action);
      assert.deepEqual(result.json(), expected, action);
    }
    const payload = { recoveryCode: 'test', newPassword: 'fixture' };
    const recover = await api.inject({ method: 'POST', url: '/api/auth/recover', payload });
    assert.equal(recover.statusCode, 200);
    assert.deepEqual(recovery, payload);
    assert.deepEqual(recover.json(), { ok: true });
    assert.deepEqual(recover.headers['set-cookie'], cookies);
    const logout = await api.inject({ method: 'POST', url: '/api/auth/logout' });
    assert.equal(logout.statusCode, 200);
    assert.deepEqual(logout.json(), { ok: true, pauseBypass: true });
    assert.deepEqual(logout.headers['set-cookie'], cookies);
  } finally {
    await api.close();
  }
}

async function verify() {
  await verifyAccountResponses();
  assert.throws(() => require.resolve('fastify'), { code: 'MODULE_NOT_FOUND' });
  const { createApp } = require('./api.bundle.js');
  let state = 'corrupt';
  let reads = 0;
  let failure;
  const limits = [];
  const history = [{
    id: 'd', status: 'ok', dedupe: false, title: '测试', episode: null, episodeLabel: '', episodeKind: '',
    subName: 'Demo', extension: { count: 0 },
  }];
  const forces = [];
  let connected = false;
  const live = {
    ok: true, at: 1, version: '5', webapi: '2', dlSpeed: 0, upSpeed: 1, dlTotal: 5, upTotal: 3,
    connectionStatus: 'connected', activeCount: 1, fetchedAt: 2,
    active: [{ hash: 'h', name: 'Demo', size: 5, progress: 0.5, dlspeed: 0, upspeed: 1, state: 'uploading', eta: 0, savePath: '' }],
  };
  const searches = [];
  const searchFailures = [];
  const { buildSearchGroup } = require('./server/search-groups');
  const { result: group } = buildSearchGroup({
    bangumiId: '1', title: 'Demo', cover: '', homeUrl: 'https://example.invalid/1', hitCount: 1,
    subgroups: new Map([['2', { id: '2', name: 'Test', hitCount: 1, sampleTitle: 'Demo 01' }]]),
  }, null, { url: 'https://example.invalid' });
  const partial = {
    query: '测试', baseId: 'a', baseName: 'Demo', searchedAt: 1, phase: 'core', partial: true, totalEpisodes: 1,
    results: [group], enriched: false, pending: true, homePending: true, timings: { total: 2, homeIncomplete: true },
  };
  const full = { ...partial, phase: 'full', enriched: true, pending: false, partial: false };
  delete full.homePending;
  const logs = Array.from({ length: 230 }, (_, i) => ({ at: i, level: 'info', msg: String(i) }));
  logs.splice(1, 3, { message: 'legacy' }, 'old', null);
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
    readPublicSubs() {
      reads++;
      return [];
    },
    readLogs() {
      reads++;
      if (failure) throw failure;
      return logs;
    },
    async searchBangumi(input) {
      searches.push(input);
      if (failure) throw failure;
      return input.phase === 'full' ? full : partial;
    },
    logSearchFailure: (message) => searchFailures.push(message),
    readDownloads(limit) {
      limits.push(limit);
      return history;
    },
    async qbStatus(force) {
      forces.push(force);
      if (connected) return live;
      if (failure) throw failure;
      return { ok: false, at: 1, error: '未配置' };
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
      const unknown = await fetch(`${base}/api/unknown`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: '{',
      });
      assert.strictEqual(unknown.status, status);
      assert.strictEqual((await unknown.json()).code, code);
      const subs = await fetch(`${base}/api/subs`);
      assert.strictEqual(subs.status, status);
      checkHeaders(subs);
      assert.strictEqual((await subs.json()).code, code);
      const res = await fetch(`${base}/api/logs`);
      assert.strictEqual(res.status, status);
      checkHeaders(res);
      assert.strictEqual((await res.json()).code, code);
    }
    assert.strictEqual(reads, 0);
    for (const route of ['downloads', 'qb/status', 'search']) {
      assert.strictEqual((await fetch(`${base}/api/${route}`)).status, 401);
    }
    assert.deepStrictEqual(searches, []);
    assert.deepStrictEqual(limits, []);
    assert.deepStrictEqual(forces, []);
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
    failure = Object.assign(new Error('请稍后重试'), { status: 429, code: 'LIMITED', retryAfter: 3 });
    const limited = await fetch(`${base}/api/logs`, { headers: { 'x-anirss-poll': '1' } });
    assert.strictEqual(limited.status, 429);
    checkHeaders(limited);
    assert.strictEqual(limited.headers.get('retry-after'), '3');
    assert.deepStrictEqual(await limited.json(), { error: '请稍后重试', code: 'LIMITED', retryAfter: 3 });
    failure = new Error('internal detail');
    const failed = await fetch(`${base}/api/logs`, { headers: { 'x-anirss-poll': '1' } });
    assert.strictEqual(failed.status, 500);
    assert.deepStrictEqual(await failed.json(), { error: '服务器内部错误', code: 'INTERNAL' });
    assert.strictEqual(reads, 3);
    failure = Object.assign(new Error('internal detail'), { status: 502, code: 'NETWORK' });
    const unavailable = await fetch(`${base}/api/qb/status`);
    assert.strictEqual(unavailable.status, 502);
    assert.deepStrictEqual(await unavailable.json(), { error: '服务器内部错误', code: 'NETWORK' });
    failure = null;
    const search = await fetch(`${base}/api/search?q=测试&q=b&baseId=a&limit=2&limit=3&phase=core&query=ignored`);
    assert.strictEqual(search.status, 200);
    assert.deepStrictEqual(await search.json(), { ok: true, ...partial });
    assert.deepStrictEqual(searches, [{ q: ['测试', 'b'], baseId: 'a', limit: ['2', '3'], phase: 'core' }]);
    const complete = await fetch(`${base}/api/search?q=测试&phase=full`);
    assert.deepEqual(await complete.json(), { ok: true, ...full });
    for (const [status, code] of [[504, 'SEARCH_TIMEOUT'], [502, 'SEARCH_FAILED'], [502, 'NOT_A_FEED'], [502, 'NETWORK']]) {
      failure = Object.assign(new Error(code), { status, code });
      const result = await fetch(`${base}/api/search`);
      assert.strictEqual(result.status, status);
      assert.deepStrictEqual(await result.json(), { code, error: code === 'NETWORK' ? '服务器内部错误' : code });
    }
    for (const statusCode of [404, 503]) {
      failure = Object.assign(new Error('internal detail'), { statusCode });
      assert.strictEqual((await fetch(`${base}/api/search`)).status, statusCode);
    }
    assert.deepStrictEqual(searchFailures, [
      'SEARCH_TIMEOUT', 'SEARCH_FAILED', 'NOT_A_FEED', '搜索失败（HTTP 502）', '搜索失败（HTTP 503）',
    ]);
    failure = null;
    for (const query of ['1', 'true', 'TRUE', '0', '1&force=1']) {
      const response = await fetch(`${base}/api/qb/status?force=${query}`);
      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(await response.json(), { ok: false, at: 1, error: '未配置' });
    }
    assert.deepStrictEqual(forces, [false, true, true, false, false, false]);
    connected = true;
    assert.deepEqual(await (await fetch(`${base}/api/qb/status`)).json(), live);
    for (const query of ['', '0', '-7', '1001', '7', '2&limit=3', 'invalid']) {
      const encoding = query === '7' ? 'gzip' : 'identity';
      const response = await fetch(`${base}/api/downloads?limit=${query}`, {
        headers: { 'Accept-Encoding': encoding },
      });
      assert.strictEqual(response.status, 200);
      checkHeaders(response);
      assert.strictEqual(response.headers.get('vary'), 'Accept-Encoding');
      assert.strictEqual(response.headers.get('content-encoding'), encoding === 'gzip' ? 'gzip' : null);
      assert.deepStrictEqual(await response.json(), { downloads: history });
    }
    assert.deepStrictEqual(limits, [200, 200, 1, 1000, 7, 200, 200]);
  } finally {
    await api.close();
  }
}

function sampleExtra(id) {
  const { ExtrasService } = require('./server/extras');
  return ExtrasService.prototype.publicExtra({
    id, name: 'Demo', source: 'magnet', hash: 'test', savePath: '/demo', magnet: '', category: '', tags: '',
    fileName: '', hardlink: { dest: '', enabled: false }, subs: [{ name: '01.ass', size: 7 }],
  });
}

function sampleFeedItems() {
  const { Engine } = require('./server/engine');
  const { parseFeed } = require('./server/rss');
  const { items } = parseFeed('<rss><channel><title>Demo</title><item><title>Demo - 01</title>' +
    '<link>https://example.invalid/1</link></item></channel></rss>', 'https://example.invalid/feed');
  assert.equal(items.length, 1);
  return Engine.prototype.annotateItems(items, { include: [], exclude: [] }, null, null);
}

async function verifyListeners(context, headers, csrfToken, password) {
  const http = require('node:http');
  const { once } = require('node:events');
  const { createDispatcher } = require('./api.bundle.js');
  const seen = [];
  const deleted = [];
  const ids = [];
  const extraDeletes = [];
  const linkActions = [];
  const subtitleActions = [];
  const summary = { ok: false, linked: 0, copied: 1, existed: 0, conflicts: 1, subs: 1, error: 'conflict' };
  const linkReport = { ...summary, files: 2, videos: 1, missing: 0, failed: 0, bytes: 5, samples: ['a'], subOffset: null };
  const subtitleResult = { ok: true, added: [{ name: '01.ass', size: 5 }], skipped: [{ name: 'a', reason: 'duplicate' }], link: null };
  const pictures = [];
  const imageData = { buffer: Buffer.from([0, 255, 128, 10]), contentType: 'image/webp' };
  const retried = [];
  let clearCalls = 0;
  let checkAllCalls = 0;
  const checkOptions = [];
  const checkResult = {
    feedTitle: 'Demo', at: 1, total: 4, newCount: 3, matchedCount: 4, skippedCount: 1,
    downloaded: 2, duplicates: 1, failed: 0, seedOnly: false, durationMs: 9, truncated: true, items: sampleFeedItems(),
  };
  const subPreviewErrors = [];
  const cacheReads = [];
  const populated = { cached: true, at: 1, feedTitle: 'Demo', items: sampleFeedItems(), total: 2, truncated: true };
  const { Engine } = require('./server/engine');
  const reader = Object.assign(Object.create(Engine.prototype), { checking: new Set(), queue: [] });
  const sub = reader.publicSub({
    id: 'demo', name: 'Demo', url: 'https://example.invalid/feed', createdAt: 1,
    lastCheck: { ok: false, error: 'fixture', at: 1 }, librarySeason: 2, meta: { episodes: '12' },
  });
  let savedSub = sub;
  const legacySub = reader.publicSub({ id: 'legacy', enabled: false, createdAt: '123' });
  const subPreview = {
    url: sub.url, feedTitle: 'Demo', fetchedAt: 1, total: 2, matched: 1, newCount: 1, truncated: false,
    items: [...sampleFeedItems(), { ...sampleFeedItems()[0], key: 'second', matched: false }],
  };
  const dispatcher = await createDispatcher({
    ...context,
    async getCover(id) { pictures.push(id); return imageData; },
    async fetchImage(url) { pictures.push(url); return imageData; },
    allowRedownload(id) {
      if (id === 'missing') throw Object.assign(new Error('记录不存在'), { status: 404, code: 'DOWNLOAD_NOT_FOUND' });
      return { ok: true, record: { id, status: 'ok', dedupe: false } };
    },
    async retryDownload(id) {
      retried.push(id);
      if (id === 'missing') throw Object.assign(new Error('记录不存在'), { status: 404, code: 'DOWNLOAD_NOT_FOUND' });
      if (id === 'pending') throw Object.assign(new Error('提交中'), { status: 409, code: 'ALREADY_PENDING' });
      return { id, status: id === 'duplicate' ? 'duplicate' : 'ok', error: '' };
    },
    clearDownloads() {
      return { cleared: clearCalls++ === 0 ? 1200 : 0 };
    },
    checkAll() {
      checkAllCalls++;
      if (checkAllCalls === 2) return { started: 0, total: 0, queued: 0, checking: 0 };
      return { started: 2, total: 4, queued: 1, checking: 3 };
    },
    readPublicSubs: () => [savedSub, legacySub],
    async createSub(body) {
      if (body.enabled === true) return { sub, check: { ...checkResult, subId: sub.id }, warning: '' };
      return { sub: { ...sub, ...body }, check: null, warning: '首次检查失败' };
    },
    findSub(id) {
      if (id === 'missing') throw Object.assign(new Error('追番不存在'), { statusCode: 404, status: 404, code: 'SUB_NOT_FOUND' });
      ids.push(id);
      return { id, enabled: id !== 'paused' };
    },
    async setSubItemSkipped(sub, key, skipped) {
      if (sub.id === 'busy') throw Object.assign(new Error('检查中'), { status: 409, code: 'ALREADY_CHECKING' });
      assert.strictEqual(sub.id, 'a%2Fb?');
      return { key, skipped, seen: false };
    },
    async checkSub(sub, options) {
      if (sub.id === 'failed') throw Object.assign(new Error('internal detail'), { status: 502, code: 'QB_UNAVAILABLE' });
      checkOptions.push(options);
      return { subId: sub.id, ...checkResult };
    },
    async previewSub(id) {
      if (id === 'html') throw Object.assign(new Error('不是 RSS'), { status: 502, code: 'NOT_A_FEED' });
      if (id === 'failed') throw Object.assign(new Error('internal detail'), { status: 502, code: 'NETWORK' });
      return { ...subPreview, sub: { ...sub, id } };
    },
    logSubPreviewFailure: (message) => subPreviewErrors.push(message),
    getCachedItems(id) {
      cacheReads.push(id);
      this.findSub(id);
      if (id === 'populated') return populated;
      return { cached: false, at: 0, feedTitle: '', items: [] };
    },
    async downloadFromSub(id, key, options) {
      if (key === 'duplicate' || key === 'failed') return { status: key, error: 'fixture' };
      return { subId: id, itemKey: key, force: options.force, status: 'ok', error: '' };
    },
    async refreshSubMeta(id, options) {
      assert.deepStrictEqual(options, { throwOnError: true });
      if (id === 'failed') throw Object.assign(new Error('upstream detail'), { status: 502, code: 'HTTP_STATUS' });
      return { ...sub, id, meta: { ...sub.meta, title: '测试番组' } };
    },
    async downloadExisting(id) {
      if (id === 'busy') throw Object.assign(new Error('检查中'), { status: 409, code: 'ALREADY_CHECKING' });
      return { subId: id, ...checkResult };
    },
    resetSub(id) { return { ...sub, id, seenCount: 0, clearedRecords: 2 }; },
    toggleSub(id, enabled) { return { ...sub, id, enabled }; },
    updateSub(id, body) {
      savedSub = { ...sub, id, ...body };
      return savedSub;
    },
    deleteSub(id) { deleted.push(id); },
    async deleteExtra(id, options) {
      if (id === 'missing') throw Object.assign(new Error('补番记录不存在'), { status: 404, code: 'EXTRA_NOT_FOUND' });
      extraDeletes.push({ id, ...options });
      return { ok: true, deletedTorrent: options.deleteTorrent && id !== 'no-hash' };
    },
    updateExtraHardlink(id, body) { linkActions.push({ id, body }); return sampleExtra(id); },
    readSubtitleJson(stream) { return this.readJson(stream, 64 * 1024 * 1024); },
    async uploadSubtitles(id, body) { subtitleActions.push(['upload', id, body]); return subtitleResult; },
    async fetchSubtitles(id, body) { subtitleActions.push(['fetch', id, body]); return { ...subtitleResult, link: summary }; },
    removeSubtitles(id, options) {
      if (id === 'missing') throw Object.assign(new Error('补番记录不存在'), { status: 404, code: 'EXTRA_NOT_FOUND' });
      subtitleActions.push(['delete', id, options]);
      return { ok: true, removed: id === 'empty' ? 0 : 1 };
    },
    async linkExtra(id) {
      linkActions.push({ id });
      if (id === 'busy') throw Object.assign(new Error('正在入库'), { status: 409, code: 'HARDLINK_BUSY' });
      return { ok: false, result: linkReport, extra: sampleExtra(id) };
    },
    findPath(id) { return { id, name: 'Test', root: '/demo', layout: '', isDefault: false }; },
    updatePath(item) { ids.push(item.id); return item; },
    deletePath(item) { deleted.push(item.id); },
    findBase(id) { ids.push(id); return { id, name: 'Test', url: 'https://example.test', note: '' }; },
    deleteBase(base) { deleted.push(base.id); },
    updateBase(base) { return { ok: true, base, affected: 0 }; },
    resolveContext(req, source) {
      const ctx = context.auth.resolveContext(req, source);
      seen.push([req.url, ctx.isSocketGateway, ctx.cookiePath, ctx.trustedProxy]);
      return ctx;
    },
  });
  const { createHttpServer } = require('./server/http-dispatch');
  const handlers = { gatewayPrefix: '/gateway', nextApi: dispatcher };
  const tcp = createHttpServer(handlers, false);
  const socket = createHttpServer(handlers, true);
  const socketPath = process.platform === 'win32'
    ? `\\\\.\\pipe\\anirss-pilot-${process.pid}`
    : path.join(__dirname, 'pilot.sock');
  const request = (target, url, method = 'GET', credentials = headers) => new Promise((resolve, reject) => {
    const req = http.request({ ...target, path: url, method, headers: credentials, agent: false }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
  try {
    await once(tcp.listen(0, '127.0.0.1'), 'listening');
    await once(socket.listen(socketPath), 'listening');
    const host = { host: '127.0.0.1', port: tcp.address().port };
    // 独立于 Fastify 注册表，按 native-api 的方法和路径核对匿名请求的入口。
    const protectedPaths = {
      GET: [
        'auth/security', 'bases', 'cover/id', 'downloads', 'export', 'extras', 'hardlink/probe',
        'image', 'logs', 'paths', 'qb/status', 'search', 'state', 'subs', 'subs/id/items',
      ],
      POST: [
        'auth/logout', 'auth/logout-all', 'auth/recovery-code', 'bases', 'check-all',
        'downloads/id/allow-redownload', 'downloads/id/retry', 'extras', 'extras/id/hardlink',
        'extras/id/subs/fetch', 'extras/id/subs/upload', 'extras/preview-paths', 'extras/status',
        'extras/upload', 'guess-episode', 'import', 'media-library/apply', 'media-library/directories',
        'media-library/preview', 'media-library/rename/apply', 'media-library/rename/preview',
        'media-library/resolve', 'media-library/subtitles/apply', 'media-library/subtitles/preview',
        'paths', 'preview', 'proxy/test', 'qb/test', 'resolve', 'subs', 'subs/id/check',
        'subs/id/download', 'subs/id/download-existing', 'subs/id/meta', 'subs/id/preview',
        'subs/id/reset', 'subs/id/toggle', 'updates/check',
      ],
      PUT: [
        'auth/password', 'auth/security', 'bases/id', 'extras/id/hardlink', 'hardlink', 'paths/id',
        'paths/default-download', 'proxy', 'qb/config', 'subs/id', 'subs/id/skip-item',
      ],
      DELETE: ['bases/id', 'downloads', 'extras/id', 'extras/id/subs', 'paths/id', 'subs/id'],
    };
    for (const [method, paths] of Object.entries(protectedPaths)) {
      for (const route of paths) {
        assert.strictEqual(await request(host, `/gateway/api/${route}`, method, {}), 401, `${method} ${route}`);
      }
    }
    assert.strictEqual(await request(host, '/gateway/api/health', 'GET', {}), 200);
    const write = { ...headers, 'X-CSRF-Token': csrfToken, Origin: `http://127.0.0.1:${host.port}` };
    const status = await fetch(`${write.Origin}/gateway/api/auth/status`);
    assert.strictEqual(status.status, 200);
    assert.ok(status.headers.get('set-cookie').includes('Path=/gateway'));
    const pre = await status.json();
    assert.ok(pre.csrfToken);
    assert.strictEqual(pre.authenticated, false);
    const postAuth = (action, cookies, token, body) => fetch(`${write.Origin}/gateway/api/auth/${action}`, {
      method: 'POST', body: JSON.stringify(body),
      headers: {
        Origin: write.Origin, 'X-CSRF-Token': token, 'Content-Type': 'application/json',
        Cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; '),
      },
    });
    const login = await postAuth('login', status.headers.getSetCookie(), pre.csrfToken, { username: 'admin', password });
    assert.strictEqual(login.status, 200);
    const cookies = login.headers.getSetCookie();
    assert.strictEqual(cookies.length, 2);
    assert.ok(cookies.every((cookie) => /Path=\/gateway\/?(;|$)/.test(cookie)));
    const logged = await login.json();
    const active = await fetch(`${write.Origin}/gateway/api/auth/status`, {
      headers: { Cookie: cookies.map((cookie) => cookie.split(';')[0]).join('; ') },
    });
    const statusBody = await active.json();
    assert.equal(statusBody.authenticated, true);
    assert.equal(statusBody.sessionType, 'password');
    assert.equal(statusBody.csrfToken, logged.csrfToken);
    assert.deepEqual(statusBody.security, logged.security);
    const logout = await postAuth('logout', cookies, logged.csrfToken);
    assert.strictEqual(logout.status, 200);
    assert.deepEqual(await logout.json(), { ok: true, pauseBypass: false });
    assert.ok(logout.headers.getSetCookie().some((cookie) => /Path=\/gateway\/?(;|$)/.test(cookie) && cookie.includes('Max-Age=0')));
    assert.strictEqual(await request(host, '/api/auth/security', 'GET', {}), 401);
    assert.strictEqual(await request(host, '/api/auth/security'), 200);
    assert.strictEqual(await request({ socketPath }, '/api/auth/security'), 200);
    for (const [method, action] of [
      ['PUT', 'security'], ['PUT', 'password'], ['POST', 'recovery-code'],
      ['POST', 'logout-all'], ['POST', 'logout'],
    ]) {
      const url = `${write.Origin}/gateway/api/auth/${action}`;
      const denied = await fetch(url, { method, headers, body: '{' });
      assert.strictEqual(denied.status, 403);
      assert.strictEqual((await denied.json()).code, 'CSRF_FAILED');
      if (action === 'logout') continue;
      const invalid = await fetch(url, { method, headers: write, body: '{' });
      assert.strictEqual(invalid.status, 400);
      assert.strictEqual((await invalid.json()).code, 'BAD_BODY');
    }
    for (const action of ['setup', 'login', 'recover', 'bypass']) {
      const denied = await fetch(`${write.Origin}/gateway/api/auth/${action}`, {
        method: 'POST', headers: { Origin: write.Origin }, body: '{',
      });
      assert.strictEqual(denied.status, 403);
      assert.strictEqual((await denied.json()).code, 'CSRF_FAILED');
    }
    for (const method of ['PUT', 'POST']) {
      assert.strictEqual(await request(host, '/api/extras/a/hardlink', method, headers), 403);
      assert.strictEqual(await request(host, '/api/extras/a%2Fb/hardlink', method, write), 404);
    }
    const link = (id, method, body) => fetch(`${write.Origin}/gateway/api/extras/${id}/hardlink`, {
      method, headers: { ...write, 'Content-Type': 'application/json' }, body,
    });
    assert.strictEqual((await link('missing', 'PUT', '{')).status, 400);
    assert.deepStrictEqual(linkActions, []);
    const linkId = 'a%2Fb?';
    const settings = { season: 0, enabled: false, offset: -1 };
    const edited = await link(encodeURIComponent(linkId), 'PUT', JSON.stringify(settings));
    assert.deepStrictEqual(await edited.json(), { ok: true, extra: sampleExtra(linkId) });
    const linkConflict = await link(encodeURIComponent(linkId), 'POST', '{');
    assert.strictEqual(linkConflict.status, 200);
    assert.deepStrictEqual(await linkConflict.json(), { ok: false, result: linkReport, extra: sampleExtra(linkId) });
    assert.deepStrictEqual(linkActions, [{ id: linkId, body: settings }, { id: linkId }]);
    const linkBusy = await link('busy', 'POST', '');
    assert.strictEqual(linkBusy.status, 409);
    assert.strictEqual((await linkBusy.json()).code, 'HARDLINK_BUSY');
    const subtitleUrl = `${write.Origin}/gateway/api/extras/${encodeURIComponent(linkId)}/subs`;
    for (const [method, suffix] of [['POST', '/upload'], ['POST', '/fetch'], ['DELETE', '']]) {
      assert.strictEqual(await request(host, `/api/extras/a/subs${suffix}`, method, headers), 403);
      assert.strictEqual(await request(host, `/api/extras/a%2Fb/subs${suffix}`, method, write), 404);
    }
    assert.deepStrictEqual(subtitleActions, []);
    for (const [action, input] of [['upload', { files: [], label: '组.V2' }], ['fetch', { url: 'https://example.invalid/sub' }]]) {
      const post = (body) => fetch(`${subtitleUrl}/${action}`, { method: 'POST', headers: write, body });
      const before = subtitleActions.length;
      assert.strictEqual((await post('{')).status, 400);
      assert.strictEqual(subtitleActions.length, before);
      assert.deepStrictEqual(await (await post(JSON.stringify(input))).json(), action === 'fetch' ? { ...subtitleResult, link: summary } : subtitleResult);
      assert.deepStrictEqual(subtitleActions.at(-1), [action, linkId, input]);
    }
    for (const [query, name, all] of [
      ['name=01%2B%23.ass', '01+#.ass', false], ['all=1', '', true], ['all=true', '', true],
      ['all=true&all=1', '', false], ['name=a&name=b', ['a', 'b'], false],
    ]) {
      const response = await fetch(`${subtitleUrl}?${query}`, { method: 'DELETE', headers: write, body: '{' });
      assert.deepStrictEqual(await response.json(), { ok: true, removed: 1 });
      assert.deepStrictEqual(subtitleActions.at(-1), ['delete', linkId, { name, all }]);
    }
    assert.strictEqual(await request(host, '/api/extras/a', 'DELETE', headers), 403);
    assert.strictEqual(await request(host, '/api/extras/a%2Fb', 'DELETE', write), 404);
    assert.strictEqual(await request(host, '/api/extras/a', 'PUT', write), 404);
    assert.deepStrictEqual(extraDeletes, []);
    const deleteResource = (path) => fetch(`${write.Origin}/gateway/api/extras/${path}`, {
      method: 'DELETE', headers: write,
    });
    for (const path of ['missing', 'missing/subs?all=1']) {
      const failure = await deleteResource(path);
      assert.equal(failure.status, 404);
      assert.deepEqual(await failure.json(), { error: '补番记录不存在', code: 'EXTRA_NOT_FOUND' });
    }
    const empty = await deleteResource('empty/subs?all=1');
    assert.equal(empty.status, 200);
    assert.deepEqual(await empty.json(), { ok: true, removed: 0 });
    const noHash = await deleteResource('no-hash?deleteTorrent=1');
    assert.equal(noHash.status, 200);
    assert.deepEqual(await noHash.json(), { ok: true, deletedTorrent: false });
    for (const [query, deleteTorrent, deleteFiles] of [
      ['', false, false], ['deleteTorrent=true&deleteFiles=1', true, true],
      ['deleteFiles=true', false, true],
      ['deleteTorrent=1&deleteFiles=false', true, false],
      ['deleteTorrent=1&deleteTorrent=true&deleteFiles=TRUE', false, false],
    ]) {
      const deletedExtra = await fetch(`${write.Origin}/gateway/api/extras/a%252Fb%3F?${query}`, {
        method: 'DELETE', headers: write, body: '{',
      });
      assert.strictEqual(deletedExtra.status, 200);
      assert.deepStrictEqual(await deletedExtra.json(), { ok: true, deletedTorrent: deleteTorrent });
      assert.deepStrictEqual(extraDeletes.at(-1), { id: 'a%2Fb?', deleteTorrent, deleteFiles });
    }
    for (const id of ['b_1', 'a%2Fb', 'a?#b', '站点', 'x'.repeat(120)]) {
      assert.strictEqual(await request(host, `/gateway/api/bases/${encodeURIComponent(id)}?a=1`, 'PUT', write), 200);
    }
    assert.deepStrictEqual(ids, ['b_1', 'a%2Fb', 'a?#b', '站点', 'x'.repeat(120)]);
    for (const path of ['/api/bases/', '/api/bases/a/', '/api/bases/a%2Fb']) {
      assert.strictEqual(await request(host, path, 'PUT', write), 404);
      assert.strictEqual(await request(host, path, 'DELETE', write), 404);
    }
    assert.strictEqual(await request(host, '/api/bases/a', 'PATCH', write), 404);
    assert.strictEqual(await request(host, '/api/bases/a', 'DELETE', headers), 403);
    assert.deepStrictEqual(deleted, []);
    assert.strictEqual(await request(host, '/gateway/api/bases/a%252Fb', 'DELETE', write), 200);
    assert.deepStrictEqual(deleted, ['a%2Fb']);
    for (const method of ['PUT', 'DELETE']) {
      assert.strictEqual(await request(host, '/api/paths/a', method, headers), 403);
      assert.strictEqual(await request(host, '/api/paths/a%2Fb', method, write), 404);
      assert.strictEqual(await request(host, '/gateway/api/paths/a%252Fb%3F', method, write), 200);
    }
    assert.strictEqual(ids.at(-1), 'a%2Fb?');
    assert.deepStrictEqual(deleted, ['a%2Fb', 'a%2Fb?']);
    assert.strictEqual(await request(host, '/api/subs', 'POST', headers), 403);
    assert.strictEqual(await request(host, '/api/subs', 'POST', write), 201);
    assert.strictEqual(await request(host, '/api/subs/missing/check', 'POST', {}), 401);
    assert.strictEqual(await request(host, '/api/subs/missing/check', 'POST', headers), 403);
    assert.strictEqual(await request(host, '/api/subs/a/check', 'GET'), 404);
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/check', 'POST', write), 404);
    const check = (id, body) => fetch(`${write.Origin}/gateway/api/subs/${id}/check`, {
      method: 'POST', headers: write, body,
    });
    assert.strictEqual((await check('missing', '{')).status, 404);
    assert.strictEqual((await check('a', '{')).status, 400);
    for (const [body, download, includeExisting] of [
      [undefined, true, false], ['{"download":false,"includeExisting":true}', false, true],
      ['{"download":"false","includeExisting":"true"}', true, false], ['{"download":null}', false, false],
    ]) {
      const response = await check('a%252Fb%3F', body);
      assert.strictEqual(response.status, 200);
      checkHeaders(response);
      assert.deepStrictEqual(await response.json(), { subId: 'a%2Fb?', ...checkResult });
      assert.deepStrictEqual(checkOptions.splice(0), [{ download, includeExisting }]);
    }
    const unavailable = await check('failed', '{}');
    assert.strictEqual(unavailable.status, 502);
    assert.deepStrictEqual(await unavailable.json(), { error: '服务器内部错误', code: 'QB_UNAVAILABLE' });
    assert.strictEqual(await request(host, '/api/check-all', 'POST', {}), 401);
    assert.strictEqual(await request(host, '/api/check-all', 'POST', headers), 403);
    assert.strictEqual(await request(host, '/api/check-all', 'GET'), 404);
    assert.strictEqual(await request(host, '/api/check-all/', 'POST', write), 404);
    assert.strictEqual(checkAllCalls, 0);
    const batch = await fetch(`${write.Origin}/gateway/api/check-all`, {
      method: 'POST', headers: { ...write, 'Content-Type': 'application/json' }, body: '{',
    });
    assert.strictEqual(batch.status, 202);
    checkHeaders(batch);
    assert.deepStrictEqual(await batch.json(), { ok: true, started: 2, total: 4, queued: 1, checking: 3 });
    assert.strictEqual(checkAllCalls, 1);
    const emptyBatch = await fetch(`${write.Origin}/api/check-all`, { method: 'POST', headers: write });
    assert.equal(emptyBatch.status, 202);
    assert.deepEqual(await emptyBatch.json(), { ok: true, started: 0, total: 0, queued: 0, checking: 0 });
    assert.equal(checkAllCalls, 2);
    assert.strictEqual(await request(host, '/api/downloads', 'DELETE', {}), 401);
    assert.strictEqual(await request(host, '/api/downloads', 'DELETE', headers), 403);
    assert.strictEqual(await request(host, '/api/downloads/', 'DELETE', write), 404);
    assert.strictEqual(clearCalls, 0);
    for (const route of ['/api/image', '/api/cover/a']) {
      assert.strictEqual(await request(host, route, 'GET', {}), 401);
      assert.strictEqual(await request(host, route, 'HEAD'), 404);
    }
    assert.strictEqual(await request(host, '/api/cover/a%2Fb'), 404);
    assert.deepStrictEqual(pictures, []);
    for (const path of ['cover/a%252Fb%3F', 'image?url=one&url=two']) {
      const response = await fetch(`${write.Origin}/gateway/api/${path}`, { headers });
      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.headers.get('content-type'), imageData.contentType);
      assert.strictEqual(response.headers.get('cache-control'), 'private, no-store');
      assert.strictEqual(response.headers.get('content-security-policy'), 'sandbox');
      assert.strictEqual(response.headers.get('content-length'), '4');
      assert.deepStrictEqual(Buffer.from(await response.arrayBuffer()), imageData.buffer);
    }
    assert.deepStrictEqual(pictures, ['a%2Fb?', ['one', 'two']]);
    const retryPath = '/api/downloads/a/retry';
    assert.strictEqual(await request(host, retryPath, 'POST', {}), 401);
    assert.strictEqual(await request(host, retryPath, 'POST', headers), 403);
    assert.strictEqual(await request(host, retryPath, 'GET'), 404);
    assert.strictEqual(await request(host, '/api/downloads/a%2Fb/retry', 'POST', write), 404);
    const allowPath = '/api/downloads/a/allow-redownload';
    assert.strictEqual(await request(host, allowPath, 'POST', {}), 401);
    assert.strictEqual(await request(host, allowPath, 'POST', headers), 403);
    assert.strictEqual(await request(host, allowPath, 'GET'), 404);
    assert.strictEqual(await request(host, '/api/downloads/a%2Fb/allow-redownload', 'POST', write), 404);
    const allow = (id) => fetch(`${write.Origin}/gateway/api/downloads/${id}/allow-redownload`, {
      method: 'POST', headers: { ...write, 'Content-Type': 'application/json' }, body: '{',
    });
    const absentDownload = await allow('missing');
    assert.strictEqual(absentDownload.status, 404);
    assert.strictEqual((await absentDownload.json()).code, 'DOWNLOAD_NOT_FOUND');
    const allowed = await allow('a%252Fb%3F');
    assert.strictEqual(allowed.status, 200);
    assert.deepStrictEqual(await allowed.json(), { ok: true, record: { id: 'a%2Fb?', status: 'ok', dedupe: false } });
    assert.deepStrictEqual(retried, []);
    const retry = (id) => fetch(`${write.Origin}/gateway/api/downloads/${id}/retry`, {
      method: 'POST', headers: { ...write, 'Content-Type': 'application/json' }, body: '{',
    });
    for (const [id, status, code] of [['missing', 404, 'DOWNLOAD_NOT_FOUND'], ['pending', 409, 'ALREADY_PENDING']]) {
      const response = await retry(id);
      assert.strictEqual(response.status, status);
      assert.strictEqual((await response.json()).code, code);
    }
    const repeated = await retry('duplicate');
    assert.strictEqual(repeated.status, 200);
    assert.deepStrictEqual(await repeated.json(), { ok: false, record: { id: 'duplicate', status: 'duplicate', error: '' } });
    const submittedRetry = await retry('a%252Fb%3F');
    assert.strictEqual(submittedRetry.status, 200);
    checkHeaders(submittedRetry);
    assert.deepStrictEqual(await submittedRetry.json(), { ok: true, record: { id: 'a%2Fb?', status: 'ok', error: '' } });
    assert.deepStrictEqual(retried, ['missing', 'pending', 'duplicate', 'a%2Fb?']);
    for (const [body, cleared] of [['{', 1200], [undefined, 0]]) {
      const response = await fetch(`${write.Origin}/gateway/api/downloads?limit=1`, {
        method: 'DELETE', headers: { ...write, 'Content-Type': 'application/json' }, body,
      });
      assert.strictEqual(response.status, 200);
      checkHeaders(response);
      assert.deepStrictEqual(await response.json(), { ok: true, cleared });
    }
    assert.strictEqual(clearCalls, 2);
    const subsUrl = `${write.Origin}/api/subs`;
    assert.strictEqual(await request(host, '/api/subs/missing/skip-item', 'PUT', headers), 403);
    assert.strictEqual(await request(host, '/api/subs/a/skip-item', 'POST', write), 404);
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/skip-item', 'PUT', write), 404);
    const skip = (id, body) => fetch(`${write.Origin}/gateway/api/subs/${id}/skip-item`, {
      method: 'PUT', headers: write, body,
    });
    assert.strictEqual((await skip('missing', '{')).status, 404);
    assert.strictEqual((await skip('a', '{')).status, 400);
    const busy = await skip('busy', '{"key":"one","skipped":true}');
    assert.strictEqual(busy.status, 409);
    assert.strictEqual((await busy.json()).code, 'ALREADY_CHECKING');
    for (const skipped of [true, false]) {
      const response = await skip('a%252Fb%3F', JSON.stringify({ key: 'one', skipped }));
      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(await response.json(), { item: { key: 'one', skipped, seen: false } });
    }
    assert.strictEqual(await request(host, '/api/subs/a/items', 'GET', {}), 401);
    for (const method of ['HEAD', 'POST']) {
      assert.strictEqual(await request(host, '/api/subs/a/items', method, write), 404);
    }
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/items'), 404);
    assert.strictEqual(await request(host, '/api/subs/a/items/'), 404);
    assert.deepStrictEqual(cacheReads, []);
    const emptyCache = await fetch(`${write.Origin}/gateway/api/subs/a%252Fb%3F/items?limit=1`, { headers });
    assert.strictEqual(emptyCache.status, 200);
    assert.deepStrictEqual(await emptyCache.json(), { cached: false, at: 0, feedTitle: '', items: [] });
    assert.deepStrictEqual(cacheReads, ['a%2Fb?']);
    const hit = await fetch(`${write.Origin}/api/subs/populated/items`, { headers });
    assert.equal(hit.status, 200);
    assert.deepEqual(await hit.json(), populated);
    const missingCache = await fetch(`${subsUrl}/missing/items`, { headers });
    assert.strictEqual(missingCache.status, 404);
    assert.strictEqual((await missingCache.json()).code, 'SUB_NOT_FOUND');
    const created = await fetch(subsUrl, { method: 'POST', headers: write, body: '{"enabled":false}' });
    assert.strictEqual(created.status, 201);
    assert.deepStrictEqual(await created.json(), { sub: { ...sub, enabled: false }, check: null, warning: '首次检查失败' });
    const seeded = await fetch(subsUrl, { method: 'POST', headers: write, body: '{"enabled":true}' });
    assert.equal(seeded.status, 201);
    assert.deepEqual(await seeded.json(), { sub, check: { ...checkResult, subId: sub.id }, warning: '' });
    const listedSubs = await fetch(subsUrl, { headers });
    assert.equal(listedSubs.status, 200);
    assert.deepEqual(await listedSubs.json(), { subs: [sub, JSON.parse(JSON.stringify(legacySub))] });
    const editedSub = await fetch(`${subsUrl}/demo`, { method: 'PUT', headers: write, body: '{"name":"Edited"}' });
    assert.equal(editedSub.status, 200);
    assert.deepEqual(await editedSub.json(), { ok: true, sub: { ...sub, name: 'Edited' } });
    const reloaded = await fetch(subsUrl, { headers });
    assert.deepEqual((await reloaded.json()).subs[0], { ...sub, name: 'Edited' });
    const missing = await fetch(`${subsUrl}/missing`, { method: 'PUT', headers: write, body: '{' });
    assert.strictEqual(missing.status, 404);
    assert.strictEqual((await missing.json()).code, 'SUB_NOT_FOUND');
    assert.strictEqual(await request(host, '/api/subs/a/toggle', 'POST', headers), 403);
    assert.strictEqual(await request(host, '/api/subs/a/toggle', 'GET', headers), 404);
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/toggle', 'POST', write), 404);
    assert.strictEqual(await request(host, '/api/subs/missing/reset', 'POST', headers), 403);
    assert.strictEqual(await request(host, '/api/subs/a/reset', 'GET', headers), 404);
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/reset', 'POST', write), 404);
    assert.strictEqual(await request(host, '/api/subs/missing/preview', 'POST', headers), 403);
    assert.strictEqual(await request(host, '/api/subs/a/preview', 'GET', headers), 404);
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/preview', 'POST', write), 404);
    const preview = (id) => fetch(`${write.Origin}/gateway/api/subs/${id}/preview`, {
      method: 'POST', headers: { ...write, 'Content-Type': 'application/json' }, body: '{',
    });
    assert.strictEqual((await preview('missing')).status, 404);
    const result = await preview('a%252Fb%3F');
    assert.strictEqual(result.status, 200);
    assert.deepStrictEqual(await result.json(), { ...subPreview, sub: { ...sub, id: 'a%2Fb?' } });
    for (const [id, code, error] of [['html', 'NOT_A_FEED', '不是 RSS'], ['failed', 'NETWORK', '服务器内部错误']]) {
      const failure = await preview(id);
      assert.strictEqual(failure.status, 502);
      assert.deepStrictEqual(await failure.json(), { code, error });
    }
    assert.deepStrictEqual(subPreviewErrors, ['不是 RSS', '预览失败（HTTP 502）']);
    const downloadPath = '/api/subs/missing/download';
    assert.strictEqual(await request(host, downloadPath, 'POST', {}), 401);
    assert.strictEqual(await request(host, downloadPath, 'POST', headers), 403);
    assert.strictEqual(await request(host, downloadPath, 'GET', headers), 404);
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/download', 'POST', write), 404);
    const download = (id, body) => fetch(`${write.Origin}/gateway/api/subs/${id}/download`, {
      method: 'POST', headers: write, body,
    });
    assert.strictEqual((await download('missing', '{')).status, 404);
    assert.strictEqual((await download('a', '{')).status, 400);
    for (const force of [undefined, false, true, 'false']) {
      const response = await download('a%252Fb%3F', JSON.stringify({ key: 'one', force }));
      assert.strictEqual(response.status, 200);
      checkHeaders(response);
      assert.deepStrictEqual(await response.json(), {
        ok: true, record: { subId: 'a%2Fb?', itemKey: 'one', force: !!force, status: 'ok', error: '' },
      });
    }
    for (const status of ['duplicate', 'failed']) {
      const outcome = await download('a', JSON.stringify({ key: status }));
      assert.equal(outcome.status, 200);
      assert.deepEqual(await outcome.json(), { ok: status === 'duplicate', record: { status, error: 'fixture' } });
    }
    const metaPath = '/api/subs/missing/meta';
    assert.strictEqual(await request(host, metaPath, 'POST', {}), 401);
    assert.strictEqual(await request(host, metaPath, 'POST', headers), 403);
    assert.strictEqual(await request(host, metaPath, 'GET', headers), 404);
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/meta', 'POST', write), 404);
    const refresh = (id) => fetch(`${write.Origin}/gateway/api/subs/${id}/meta`, {
      method: 'POST', headers: { ...write, 'Content-Type': 'application/json' }, body: '{',
    });
    const missingMeta = await refresh('missing');
    assert.strictEqual(missingMeta.status, 404);
    assert.strictEqual((await missingMeta.json()).code, 'SUB_NOT_FOUND');
    const failedMeta = await refresh('failed');
    assert.strictEqual(failedMeta.status, 502);
    assert.deepStrictEqual(await failedMeta.json(), { error: '服务器内部错误', code: 'HTTP_STATUS' });
    const refreshed = await refresh('a%252Fb%3F');
    assert.strictEqual(refreshed.status, 200);
    checkHeaders(refreshed);
    assert.deepStrictEqual(await refreshed.json(), { ok: true, sub: { ...sub, id: 'a%2Fb?', meta: { ...sub.meta, title: '测试番组' } } });
    const existingPath = '/api/subs/missing/download-existing';
    assert.strictEqual(await request(host, existingPath, 'POST', {}), 401);
    assert.strictEqual(await request(host, existingPath, 'POST', headers), 403);
    assert.strictEqual(await request(host, existingPath, 'GET', headers), 404);
    assert.strictEqual(await request(host, '/api/subs/a%2Fb/download-existing', 'POST', write), 404);
    const existing = (id) => fetch(`${write.Origin}/gateway/api/subs/${id}/download-existing`, {
      method: 'POST', headers: { ...write, 'Content-Type': 'application/json' }, body: '{',
    });
    const missingExisting = await existing('missing');
    assert.strictEqual(missingExisting.status, 404);
    assert.strictEqual((await missingExisting.json()).code, 'SUB_NOT_FOUND');
    const conflict = await existing('busy');
    assert.strictEqual(conflict.status, 409);
    assert.strictEqual((await conflict.json()).code, 'ALREADY_CHECKING');
    const submitted = await existing('a%252Fb%3F');
    assert.strictEqual(submitted.status, 200);
    checkHeaders(submitted);
    assert.deepStrictEqual(await submitted.json(), { subId: 'a%2Fb?', ...checkResult });
    const reset = (id) => fetch(`${write.Origin}/gateway/api/subs/${id}/reset`, {
      method: 'POST', headers: { ...write, 'Content-Type': 'application/json' }, body: '{',
    });
    const absent = await reset('missing');
    assert.strictEqual(absent.status, 404);
    assert.strictEqual((await absent.json()).code, 'SUB_NOT_FOUND');
    const cleared = await reset('a%252Fb%3F');
    assert.strictEqual(cleared.status, 200);
    assert.deepStrictEqual(await cleared.json(), { ok: true, sub: { ...sub, id: 'a%2Fb?', seenCount: 0, clearedRecords: 2 } });
    const toggle = (id, body) => fetch(`${subsUrl}/${id}/toggle`, { method: 'POST', headers: write, body });
    assert.strictEqual((await toggle('missing', '{')).status, 404);
    assert.strictEqual((await toggle('a', '{')).status, 400);
    for (const [id, body, enabled] of [['a', '', false], ['paused', '{}', true], ['paused', '{"enabled":false}', false], ['a', '{"enabled":"false"}', true]]) {
      const response = await toggle(id, body);
      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(await response.json(), { ok: true, sub: { ...sub, id, enabled } });
    }
    assert.strictEqual(await request(host, '/gateway/api/subs/a%252Fb%3F/toggle', 'POST', write), 200);
    assert.strictEqual(ids.at(-1), 'a%2Fb?');
    ids.length = 0;
    for (const method of ['PUT', 'DELETE']) {
      assert.strictEqual(await request(host, '/api/subs/a', method, headers), 403);
      assert.strictEqual(await request(host, '/api/subs/a%2Fb', method, write), 404);
      assert.strictEqual(await request(host, '/gateway/api/subs/a%252Fb%3F', method, write), 200);
    }
    assert.deepStrictEqual(ids, ['a%2Fb?', 'a%2Fb?']);
    assert.strictEqual(deleted.at(-1), 'a%2Fb?');
    seen.length = 0;
    const prefixed = '/gateway/api/logs?a=1&a=2';
    assert.strictEqual(await request(host, prefixed), 200);
    assert.strictEqual(await request({ socketPath }, '/api/logs'), 200);
    assert.strictEqual(await request(host, '/api%2Flogs'), 200);
    assert.strictEqual(await request({ socketPath }, '/gateway/api/health'), 200);
    assert.strictEqual(await request(host, '/api%252Flogs'), 404);
    assert.strictEqual(await request(host, '/api/%ZZ'), 400);
    assert.deepStrictEqual(seen, [
      [prefixed, false, '/gateway/', false],
      ['/api/logs', true, '/gateway/', true],
      ['/api%2Flogs', false, '/', false],
    ]);
    seen.length = 0;
    const unknown = '/gateway/api/unknown%3Fid?query=1';
    assert.strictEqual(await request(host, unknown, 'GET', {}), 401);
    assert.strictEqual(await request({ socketPath }, '/api/auth/login', 'GET', {}), 401);
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      assert.strictEqual(await request(host, unknown, method), 403);
    }
    const miss = await fetch(`${write.Origin}${unknown}`, {
      method: 'PATCH', headers: { ...write, 'Content-Type': 'application/json' }, body: '{',
    });
    assert.strictEqual(miss.status, 404);
    assert.deepStrictEqual(await miss.json(), { error: '接口不存在：PATCH /api/unknown?id', code: 'API_NOT_FOUND' });
    assert.strictEqual(seen.length, 7);
    const missingSub = await fetch(`${write.Origin}/api/subs/missing/check`, { headers });
    assert.strictEqual(missingSub.status, 404);
    assert.strictEqual((await missingSub.json()).code, 'SUB_NOT_FOUND');
    assert.strictEqual(await request(host, '/api/subs/'), 404);
    assert.strictEqual(await request(host, '/api/subs', 'HEAD'), 404);
    assert.strictEqual(await request(host, '/api/subs', 'PUT', write), 404);
    assert.strictEqual(await request(host, '/api/logs/'), 404);
    assert.strictEqual(await request(host, '/api/logs', 'POST', write), 404);
    assert.strictEqual(await request(host, '/api/paths', 'PUT', write), 404);
    assert.strictEqual(await request(host, '/api/bases', 'DELETE', write), 404);
    assert.strictEqual(await request(host, '/api/downloads', 'POST', write), 404);
    assert.strictEqual(await request(host, '/api/updates/check', 'GET'), 404);
    assert.strictEqual(await request(host, '/api/proxy', 'POST', write), 404);
    assert.strictEqual(await request(host, '/api/proxy/test', 'PUT', write), 404);
    assert.strictEqual(await request(host, '/api/qb/config', 'POST', write), 404);
    assert.strictEqual(await request(host, '/api/qb/test', 'PUT', write), 404);
    seen.length = 0;
    assert.deepStrictEqual(await Promise.all([
      request(host, '/api/logs?tcp', 'GET', {}),
      request({ socketPath }, '/api/logs?socket'),
      request(host, '/api/logs?tcp-active'),
      request({ socketPath }, '/api/logs?socket-anon', 'GET', {}),
    ]), [401, 200, 200, 401]);
    assert.deepStrictEqual(seen.sort(), [
      ['/api/logs?socket', true, '/gateway/', true],
      ['/api/logs?socket-anon', true, '/gateway/', true],
      ['/api/logs?tcp', false, '/', false],
      ['/api/logs?tcp-active', false, '/', false],
    ]);
  } finally {
    await Promise.all([tcp, socket].map((server) => new Promise((resolve) => server.close(resolve))));
    await dispatcher.close();
  }
}

async function verifyCli(auth, checkRevoked) {
  // Docker 将此文件直接链接为 anirss，解释器声明必须位于文件开头。
  assert.ok(fs.readFileSync(path.join(__dirname, 'server/cli.js'), 'utf8').startsWith('#!/usr/bin/env node\n'));
  const { createResetServer, requestPasswordReset } = require('./server/control');
  const { once } = require('node:events');
  const { randomBytes } = require('node:crypto');
  const socketPath = process.platform === 'win32'
    ? `\\\\.\\pipe\\anirss-reset-${randomBytes(12).toString('hex')}`
    : path.join(__dirname, 'reset.sock');
  const server = createResetServer((password) => auth.resetPassword(password, { source: '容器终端' }));
  const password = randomBytes(24).toString('hex');
  const invalid = require('node:http').createServer((req, res) => {
    req.resume();
    res.end('{}');
  });
  await once(invalid.listen(socketPath), 'listening');
  try {
    await assert.rejects(requestPasswordReset(socketPath, password), /无法解析的响应/);
  } finally {
    await new Promise((resolve) => invalid.close(resolve));
  }
  try {
    await once(server.listen(socketPath), 'listening');
    await new Promise((resolve, reject) => {
      const child = execFile(process.execPath, [
        '--no-global-search-paths', 'server/cli.js', 'reset-password', '--password-stdin',
      ], {
        cwd: __dirname, timeout: 10000,
        env: { ...process.env, ANIRSS_PASSWORD_SOCKET: socketPath },
      }, (err, stdout, stderr) => {
        if (stdout.includes(password) || stderr.includes(password)) return reject(new Error('CLI 输出泄露密码'));
        if (err || stderr || !stdout.includes('已吊销旧会话')) return reject(new Error('CLI 密码重置失败'));
        resolve();
      });
      child.stdin.on('error', reject);
      child.stdin.end(`${password}\n`);
    });
    await checkRevoked();
    const login = await auth.login({ username: 'admin', password }, { clientIp: '127.0.0.1' });
    assert.ok(login.record);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const proxyConfig = {
  enabled: false, type: 'http', host: '', port: 8080, username: '', hasPassword: false, noProxy: '',
  skipTlsVerify: false, scopes: ['rss'], configured: false, label: '',
};
const qbConfig = {
  baseUrl: '', username: '', hasPassword: false, skipTlsVerify: false, verifiedAt: 0, lastTest: null,
};
const qbTest = { ok: true, version: '5', webapi: '2', defaultSavePath: '/demo', baseUrl: 'http://localhost' };
const proxyFailure = {
  ok: false, status: 0, error: 'timeout', proxy: proxyConfig, at: 1, bytes: 0, durationMs: 3, url: 'http://proxy-test.invalid/',
};

async function verifyProxyTest(base, headers, csrfToken, calls) {
  const valid = { ...headers, Origin: base, 'X-CSRF-Token': csrfToken };
  const post = (credentials, body) => fetch(`${base}/api/proxy/test`, { method: 'POST', headers: credentials, body });
  for (const [credentials, status, code] of [
    [{}, 401, 'AUTH_REQUIRED'],
    [headers, 403, 'CSRF_FAILED'],
    [{ ...valid, Origin: 'https://other.example.test' }, 403, 'INVALID_ORIGIN'],
    [valid, 400, 'BAD_BODY'],
  ]) {
    const res = await post(credentials, '{');
    assert.strictEqual(res.status, status);
    assert.strictEqual((await res.json()).code, code);
  }
  assert.deepStrictEqual(calls, []);
  const input = { url: 'http://proxy-test.invalid/', proxy: { enabled: true, useSavedPassword: false } };
  const res = await post(valid, JSON.stringify(input));
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), proxyFailure);
  assert.deepStrictEqual(calls, [input]);
}

async function verifyWriteAccess(base, headers, csrfToken, saves, path, method = 'PUT') {
  const valid = { ...headers, Origin: base, 'X-CSRF-Token': csrfToken };
  const write = (credentials, body) => fetch(`${base}${path}`, {
    method, headers: credentials, body,
  });
  for (const [credentials, status, code] of [
    [{}, 401, 'AUTH_REQUIRED'],
    [headers, 403, 'CSRF_FAILED'],
    [{ ...valid, Origin: 'https://other.example.test' }, 403, 'INVALID_ORIGIN'],
    [valid, 400, 'BAD_BODY'],
  ]) {
    const res = await write(credentials, '{');
    assert.strictEqual(res.status, status);
    assert.strictEqual((await res.json()).code, code);
  }
  assert.deepStrictEqual(saves, []);
  return (input) => write(valid, JSON.stringify(input));
}

async function verifyConfig(base, headers, csrfToken, saves, path, key) {
  const submit = await verifyWriteAccess(base, headers, csrfToken, saves, path);
  const input = { username: 'demo', password: '', clearPassword: true, skipTlsVerify: false };
  const res = await submit(input);
  assert.strictEqual(res.status, 200);
  assert.deepStrictEqual(await res.json(), { ok: true, [key]: { ...(key === 'qb' ? qbConfig : proxyConfig), passwordCleared: false } });
  assert.deepStrictEqual(saves, [input]);
}

async function verifyQbJson(base, headers, csrfToken, inputs, qbFailures) {
  const valid = { ...headers, Origin: base, 'X-CSRF-Token': csrfToken };
  const post = (body, credentials = valid) => fetch(`${base}/api/qb/test`, {
    method: 'POST', headers: credentials, body,
  });
  assert.strictEqual((await post('{', {})).status, 401);
  assert.strictEqual((await post('{', headers)).status, 403);
  for (const body of ['{', '[]', 'null', 'false', '1']) {
    const res = await post(body, { ...valid, 'Content-Type': 'application/json' });
    assert.strictEqual(res.status, 400);
    assert.strictEqual((await res.json()).code, 'BAD_BODY');
  }
  assert.deepStrictEqual(inputs, []);
  const limit = 2 * 1024 * 1024;
  for (const body of [undefined, '  ', '{}'.padEnd(limit)]) {
    const tested = await post(body);
    assert.strictEqual(tested.status, 200);
    assert.deepEqual(await tested.json(), qbTest);
  }
  const input = { username: '测试', useSavedPassword: false, password: null };
  assert.strictEqual((await post(JSON.stringify(input), { ...valid, 'Content-Type': 'application/octet-stream' })).status, 200);
  await assert.rejects(post('{}'.padEnd(limit + 1)), /fetch failed/);
  assert.strictEqual((await post('{}')).status, 200);
  assert.deepStrictEqual(inputs, [{}, {}, {}, input, {}]);
  for (const [status, code] of [[502, 'QB_AUTH'], [504, 'QB_TIMEOUT'], [502, 'UNEXPECTED']]) {
    const res = await post(JSON.stringify({ status, code }));
    assert.strictEqual(res.status, status);
    const error = code === 'UNEXPECTED' ? '服务器内部错误' : `模拟错误 ${code}`;
    assert.deepStrictEqual(await res.json(), { error, code });
  }
  assert.deepStrictEqual(qbFailures, ['模拟错误 QB_AUTH', '模拟错误 QB_TIMEOUT']);
}

async function verifyUpdates(base, headers, csrfToken, calls, failures) {
  const url = `${base}/api/updates/check`;
  const valid = { ...headers, Origin: base, 'X-CSRF-Token': csrfToken };
  const post = (credentials, body) => fetch(url, { method: 'POST', headers: credentials, body });
  for (const [credentials, status, code] of [
    [{}, 401, 'AUTH_REQUIRED'],
    [headers, 403, 'CSRF_FAILED'],
    [{ ...valid, 'X-CSRF-Token': 'invalid' }, 403, 'CSRF_FAILED'],
    [{ ...valid, Origin: 'https://other.example.test' }, 403, 'INVALID_ORIGIN'],
    [{ ...valid, 'Sec-Fetch-Site': 'cross-site' }, 403, 'CROSS_SITE'],
  ]) {
    const res = await post({ ...credentials, 'Content-Type': 'application/json' }, '{');
    assert.strictEqual(res.status, status);
    checkHeaders(res);
    assert.strictEqual((await res.json()).code, code);
  }
  assert.strictEqual(calls(), 0);
  const failed = await post(valid);
  assert.strictEqual(failed.status, 502);
  const message = '无法从 GitHub 检查更新，请确认 AniRSS 能访问 GitHub 后重试。';
  assert.deepStrictEqual(await failed.json(), { error: message, code: 'UPDATE_CHECK_FAILED' });
  assert.deepStrictEqual(failures, [message]);
  const expected = {
    latestVersion: '9.9.9', updateAvailable: true,
    releaseUrl: 'https://github.com/StoneBeast/anirss/releases/tag/v9.9.9',
  };
  for (const body of ['{}', '{', undefined]) {
    const res = await post({ ...valid, 'Content-Type': 'application/json' }, body);
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(await res.json(), expected);
  }
  assert.strictEqual(calls(), 2, '失败后可重试，成功后复用缓存');
  assert.strictEqual((await post(headers)).status, 403, '缓存命中仍须验证 CSRF');
}

async function verifySessions() {
  const { createApp } = require('./api.bundle.js');
  const { createStateCache } = require('./server/state-cache');
  const { createUpdateChecker } = require('./server/updates');
  const { AuthManager, COOKIE_SESSION } = require('./server/auth');
  const { Store } = require('./server/store');
  const { APP_NAME, APP_VERSION } = require('./server/util');
  const store = new Store(path.join(__dirname, 'data', 'config.json'), { secret: { env: {} } });
  const auth = new AuthManager(store, { envTrustedProxies: '', externalOrigin: '' });
  let reads = 0;
  let revision = 1;
  let builds = 0;
  let checks = 0;
  let releaseCalls = 0;
  const failures = [];
  const inputs = [];
  const presets = [];
  const previews = [];
  const previewFailures = [];
  const imports = [];
  let exportsRead = 0;
  const { Engine } = require('./server/engine');
  const isolated = new Engine(new Store(path.join(__dirname, 'backup', 'config.json'), { secret: { env: {} } }));
  isolated.importConfig({
    paths: [{ id: 'p', name: '动画', root: path.join(__dirname, 'library') }],
    subs: [{ id: 's', name: 'Test', enabled: false, seen: { first: 1 } }],
    extras: [{ id: 'x', name: 'Test', source: 'magnet' }],
  });
  const backup = JSON.parse(JSON.stringify(isolated.exportConfig()));
  // 历史配置的对象检查也接受数组，导入备份则会剥离补番的 qB 快照。
  const historical = isolated.store.normalize({
    ...isolated.data, qb: { ...isolated.data.qb, lastTest: [] },
    extras: [{ ...isolated.data.extras[0], qb: [] }],
  });
  assert.deepEqual(historical.qb.lastTest, []);
  assert.deepEqual(historical.extras[0].qb, []);
  const mediaReads = [];
  const mediaRow = { source: 'a', target: 'b', reason: '', status: 'ready' };
  const toolReport = (apply) => ({
    directory: '/demo', rows: [{ ...mediaRow, status: apply ? 'done' : 'ready' }], ...(apply ? {} : { token: 'preview' }),
  });
  const libraryReport = (apply) => ({
    source: '/src', library: '/lib', seriesFolder: 'Demo', seasonFolder: 'Season 1', folders: ['Demo', 'Season 1'],
    destRoot: '/lib/Demo/Season 1', scanned: 1, skipped: 0, unmatchedSubtitles: 0,
    rows: [{ ...mediaRow, kind: 'video', status: apply ? 'linked' : 'ready' }], ...(apply ? {} : { token: 'preview' }),
  });
  const extraInputs = [];
  const probes = [];
  const hardlinkSaves = [];
  const magnets = [];
  const torrents = [];
  const extras = [{ ...sampleExtra('x'), qb: historical.extras[0].qb }];
  let extraReads = 0;
  let refreshes = 0;
  const previewResult = {
    url: 'https://example.invalid/feed', feedTitle: 'Demo', fetchedAt: 1, total: 1, matched: 1, truncated: false, items: sampleFeedItems(),
  };
  const defaults = [];
  const saves = [];
  const proxySaves = [];
  const proxyTests = [];
  const createdBases = [];
  let allowCustomBases = false;
  const qbFailures = [];
  const engine = { data: store.data, cache: new Map(), log() {} };
  const { findBase, findPath, updatePath, updateBase } = require('./server/api-operations').createApiOperations(store, engine, false);
  const context = {
    findBase,
    updateBase,
    findPath,
    updatePath,
    readJson: require('./server/json-body').readJson,
    readMediaSubtitleJson(stream) { return this.readJson(stream, 12 * 1024 * 1024); },
    async manageMediaTool(action, apply, body) {
      mediaReads.push({ action, apply, body });
      return toolReport(apply);
    },
    async manageMediaLibrary(body, apply) {
      mediaReads.push({ body, apply });
      return libraryReport(apply);
    },
    exportConfig() { exportsRead++; return backup; },
    readImportJson(stream) { return this.readJson(stream, 12 * 1024 * 1024); },
    importConfig(body) { imports.push(body); return isolated.importConfig(body); },
    async listMediaDirectories(body) {
      mediaReads.push(body);
      return { current: '', parent: null, authorized: true, directories: [] };
    },
    resolveMediaPaths(body) {
      mediaReads.push(body);
      if (body.season) return { root: '/demo', import: { path: '/demo/S1', folders: ['S1'] } };
      return { root: '/demo', import: { error: '缺少季号' } };
    },
    readExtras() { extraReads++; return extras; },
    probeHardlinkPath(target) { probes.push(target); return { path: target, writable: false, exists: false, nearest: '', message: 'missing' }; },
    saveHardlink(body) { hardlinkSaves.push(body); return body; },
    readTorrentJson(stream) { return this.readJson(stream, 12 * 1024 * 1024); },
    async addMagnet(body) { magnets.push(body); return extras[0]; },
    async addTorrentFile(body) { torrents.push(body); return { ...extras[0], source: 'file' }; },
    async refreshExtras() {
      refreshes++;
      if (refreshes === 2) return { ok: true, at: 2, missing: 0, hardlinked: 1, extras };
      return { ok: false, error: '未连接', at: 1, missing: 0, hardlinked: 0, extras };
    },
    previewExtraPaths(body) { extraInputs.push(body); return { entries: [{ name: 'Demo', error: '路径无效' }, { name: 'A', savePath: '/tmp', destResolved: '' }] }; },
    async testProxy(input) {
      proxyTests.push(input);
      return { ...proxyFailure, proxy: { ...proxyConfig, password: 'fixture' } };
    },
    saveProxy(input) {
      proxySaves.push(input);
      return { ...proxyConfig, password: 'fixture', passwordCleared: false };
    },
    saveQb(input) {
      saves.push(input);
      return { ...qbConfig, password: 'fixture', passwordCleared: false };
    },
    logQbFailure: (message) => qbFailures.push(message),
    async testQb(input) {
      if (input.status) {
        throw Object.assign(new Error(`模拟错误 ${input.code}`), input, { cause: 'internal detail' });
      }
      inputs.push(input);
      return qbTest;
    },
    app: APP_NAME, version: APP_VERSION, socket: false, port: null,
    auth,
    checkForUpdates: createUpdateChecker({
      async fetchRelease() {
        if (++releaseCalls === 1) throw new Error('upstream detail');
        const release = { tag_name: 'v9.9.9', draft: false, prerelease: false };
        return { buffer: Buffer.from(JSON.stringify(release)) };
      },
    }),
    logUpdateFailure: (message) => failures.push(message),
    resolveContext: (req) => auth.resolveContext(req, { isSocketGateway: false, gatewayPrefix: '' }),
    readBases: () => store.data.bases,
    requireCustomBases() {
      if (!allowCustomBases) throw Object.assign(new Error('builtin'), { status: 403, code: 'BASES_BUILTIN' });
    },
    createBase(input) {
      createdBases.push(input);
      return { ...input, id: 'b_test', createdAt: 1 };
    },
    readPaths: () => store.data.paths,
    createPath(input) {
      presets.push(input);
      return { ...input, id: 'p_1', isDefault: false, createdAt: 1 };
    },
    guessEpisode: require('./server/engine').Engine.prototype.guessEpisodeTool,
    async resolveName({ url, meta }) { return { url, name: 'Demo', feedTitle: 'Demo', meta }; },
    async previewInput(input) {
      previews.push(input);
      if (input.html) return require('./server/rss').parseFeed(input.html, previewResult.url);
      if (input.fail) throw Object.assign(new Error('upstream detail'), { status: 502, code: 'HTTP_STATUS' });
      return previewResult;
    },
    logPreviewFailure: (message) => previewFailures.push(message),
    setDefaultDownload(input) {
      defaults.push(input);
      return { libraryId: input.libraryId };
    },
    readState: createStateCache({
      stateEtag() {
        checks++;
        return `"rev-${revision}"`;
      },
      state: () => ({ revision, builds: ++builds }),
    }),
    readLogs() {
      reads++;
      return store.data.logs;
    },
  };
  const api = createApp(context);
  // 预编码响应直接发送 Buffer，另用已注册的序列化器核对模型不会遗漏字段。
  const serializers = new Map();
  api.addHook('onRequest', async (request, reply) => {
    if (request.url === '/api/export' || request.url === '/api/state') {
      serializers.set(request.url, reply.getSerializationFunction(200));
    }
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
    const setup = await fetch(`${base}/api/updates/check`, { method: 'POST' });
    assert.strictEqual(setup.status, 401);
    assert.strictEqual((await setup.json()).code, 'AUTH_SETUP_REQUIRED');
    const password = require('node:crypto').randomBytes(24).toString('hex');
    const { rawToken, record } = await auth.setup({ password }, { clientIp: '127.0.0.1' });
    await denied({});
    const headers = { Cookie: `${COOKIE_SESSION}=${rawToken}` };
    for (const [route, input, expected] of [
      ['directories', { path: '' }, { current: '', parent: null, authorized: true, directories: [] }],
      ['resolve', { libraryId: 'demo', season: 1 }, { root: '/demo', import: { path: '/demo/S1', folders: ['S1'] } }],
      ['resolve', { libraryId: 'demo', season: 0 }, { root: '/demo', import: { error: '缺少季号' } }],
    ]) {
      mediaReads.length = 0;
      const submit = await verifyWriteAccess(base, headers, record.csrfToken, mediaReads, `/api/media-library/${route}`, 'POST');
      assert.deepStrictEqual(await (await submit(input)).json(), expected);
      assert.deepStrictEqual(mediaReads, [input]);
    }
    for (const action of ['preview', 'apply']) {
      mediaReads.length = 0;
      const submit = await verifyWriteAccess(base, headers, record.csrfToken, mediaReads, `/api/media-library/${action}`, 'POST');
      const apply = action === 'apply';
      const body = { token: 'preview', apply: !apply };
      assert.deepStrictEqual(await (await submit(body)).json(), libraryReport(apply));
      assert.deepStrictEqual(mediaReads, [{ body, apply }]);
    }
    for (const tool of ['subtitles', 'rename']) {
      for (const action of ['preview', 'apply']) {
        mediaReads.length = 0;
        const path = `/api/media-library/${tool}/${action}`;
        const submit = await verifyWriteAccess(base, headers, record.csrfToken, mediaReads, path, 'POST');
        const body = { action: 'ignored', apply: action !== 'apply', token: 'preview' };
        assert.deepStrictEqual(await (await submit(body)).json(), toolReport(action === 'apply'));
        assert.deepStrictEqual(mediaReads, [{ action: tool, apply: action === 'apply', body }]);
      }
    }
    const exportUrl = `${base}/api/export`;
    assert.strictEqual((await fetch(exportUrl)).status, 401);
    assert.strictEqual(exportsRead, 0);
    const attachment = await fetch(exportUrl, { headers });
    assert.strictEqual(attachment.status, 200);
    assert.strictEqual(attachment.headers.get('cache-control'), 'no-store');
    assert.match(attachment.headers.get('content-disposition'), /^attachment; filename="anirss-backup-\d{8}\.json"$/);
    assert.strictEqual(attachment.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.deepEqual(JSON.parse(serializers.get('/api/export')(backup)), backup);
    const json = JSON.stringify(backup, null, 2);
    assert.strictEqual(Number(attachment.headers.get('content-length')), Buffer.byteLength(json));
    assert.strictEqual(await attachment.text(), json);
    const restore = await verifyWriteAccess(base, headers, record.csrfToken, imports, '/api/import', 'POST');
    const restored = await restore({ data: backup });
    assert.equal(restored.status, 200);
    assert.deepEqual(await restored.json(), {
      ok: true, imported: { paths: 1, subs: 1, extras: 1, hardlink: 1 },
      totals: { bases: 2, paths: 1, subs: 1, extras: 1 }, passwordsCleared: { qb: false, proxy: false }, note: '',
    });
    assert.deepEqual(isolated.data.subs[0].seen, { first: 1 });
    assert.equal(isolated.data.subs[0].enabled, false);
    assert.deepStrictEqual(imports, [{ data: backup }]);
    const extraUrl = `${base}/api/extras`;
    const probeUrl = `${base}/api/hardlink/probe?path=%2Fa%2Bb%20c%23d`;
    assert.strictEqual((await fetch(probeUrl)).status, 401);
    assert.deepStrictEqual(probes, []);
    assert.deepStrictEqual(await (await fetch(probeUrl, { headers })).json(), {
      ok: true, probe: { path: '/a+b c#d', writable: false, exists: false, nearest: '', message: 'missing' },
    });
    assert.deepStrictEqual(probes, ['/a+b c#d']);
    const saveLink = await verifyWriteAccess(base, headers, record.csrfToken, hardlinkSaves, '/api/hardlink');
    const linkInput = { ...store.data.hardlink, mode: 'mirror', stripRoot: false };
    assert.deepStrictEqual(await (await saveLink(linkInput)).json(), { ok: true, hardlink: linkInput });
    assert.deepStrictEqual(hardlinkSaves, [linkInput]);
    assert.strictEqual((await fetch(extraUrl)).status, 401);
    assert.strictEqual(extraReads, 0);
    assert.deepStrictEqual(await (await fetch(`${extraUrl}?limit=0`, { headers })).json(), { extras });
    assert.strictEqual(extraReads, 1);
    const refresh = (credentials) => fetch(`${extraUrl}/status`, { method: 'POST', headers: credentials, body: '{' });
    const validRefresh = { ...headers, Origin: base, 'X-CSRF-Token': record.csrfToken, 'Content-Type': 'application/json' };
    assert.strictEqual((await refresh({})).status, 401);
    assert.strictEqual((await refresh(headers)).status, 403);
    assert.strictEqual((await refresh({ ...validRefresh, Origin: 'https://other.example.test' })).status, 403);
    assert.strictEqual(refreshes, 0);
    const extraStatus = await refresh(validRefresh);
    assert.strictEqual(extraStatus.status, 200);
    assert.deepStrictEqual(await extraStatus.json(), { ok: false, error: '未连接', at: 1, missing: 0, hardlinked: 0, extras });
    assert.strictEqual(refreshes, 1);
    assert.deepStrictEqual(await (await refresh(validRefresh)).json(), { ok: true, at: 2, missing: 0, hardlinked: 1, extras });
    for (const [path, requests, source] of [['/api/extras', magnets, 'magnet'], ['/api/extras/upload', torrents, 'file']]) {
      const postExtra = await verifyWriteAccess(base, headers, record.csrfToken, requests, path, 'POST');
      const input = source === 'file' ? { fileBase64: 'YQ==' } : { magnet: 'magnet:?dn=Demo' };
      const createdExtra = await postExtra(input);
      assert.strictEqual(createdExtra.status, 201);
      assert.deepStrictEqual(await createdExtra.json(), { ok: true, extra: { ...extras[0], source } });
      assert.deepStrictEqual(requests, [input]);
    }
    const plan = await verifyWriteAccess(base, headers, record.csrfToken, extraInputs, '/api/extras/preview-paths', 'POST');
    const batch = { entries: [{ name: 'Demo', season: 2 }] };
    assert.deepStrictEqual(await (await plan(batch)).json(), { entries: [{ name: 'Demo', error: '路径无效' }, { name: 'A', savePath: '/tmp', destResolved: '' }] });
    assert.deepStrictEqual(extraInputs, [batch]);
    const inspectFeed = (action, body) => fetch(`${base}/api/${action}`, {
      method: 'POST', headers: validRefresh, body: JSON.stringify(body),
    });
    for (const meta of [null, { title: 'Demo', tags: ['test'], nested: { value: 0 } }]) {
      const url = previewResult.url;
      const resolved = await inspectFeed('resolve', { url, meta });
      assert.equal(resolved.status, 200);
      assert.deepEqual(await resolved.json(), { ok: true, url, name: 'Demo', feedTitle: 'Demo', meta });
    }
    const text = 'Demo - 01\nDemo\nDemo [01-12]';
    const guesses = await inspectFeed('guess-episode', { text });
    assert.equal(guesses.status, 200);
    assert.deepEqual(await guesses.json(), { ok: true, ...context.guessEpisode(text) });
    const preview = await verifyWriteAccess(base, headers, record.csrfToken, previews, '/api/preview', 'POST');
    const filters = { baseId: 'b_1', path: 'feed', include: 'Demo', exclude: '', ignoreCase: false };
    const previewed = await preview(filters);
    assert.strictEqual(previewed.status, 200);
    assert.deepStrictEqual(await previewed.json(), previewResult);
    assert.deepStrictEqual(previews, [filters]);
    const failedPreview = await preview({ fail: true });
    assert.strictEqual(failedPreview.status, 502);
    assert.deepStrictEqual(await failedPreview.json(), { code: 'HTTP_STATUS', error: '服务器内部错误' });
    const html = await preview({ html: '<html><body>upstream detail</body></html>' });
    const message = '该地址返回的是网页而不是 RSS/Atom，请检查追番地址';
    assert.strictEqual(html.status, 502);
    assert.deepStrictEqual(await html.json(), { code: 'NOT_A_FEED', error: message });
    assert.deepStrictEqual(previewFailures, ['预览失败（HTTP 502）', message]);
    const addPath = await verifyWriteAccess(base, headers, record.csrfToken, presets, '/api/paths', 'POST');
    const preset = { name: '动画', root: '/demo', layout: '' };
    const added = await addPath(preset);
    assert.strictEqual(added.status, 201);
    assert.deepStrictEqual(await added.json(), { ok: true, path: { ...preset, id: 'p_1', isDefault: false, createdAt: 1 } });
    assert.deepStrictEqual(presets, [preset]);
    const selectDefault = await verifyWriteAccess(base, headers, record.csrfToken, defaults, '/api/paths/default-download');
    for (const libraryId of ['p_1', '']) {
      const result = await selectDefault({ libraryId });
      assert.strictEqual(result.status, 200);
      assert.deepStrictEqual(await result.json(), { libraryId });
    }
    assert.deepStrictEqual(defaults, [{ libraryId: 'p_1' }, { libraryId: '' }]);
    await verifyConfig(base, headers, record.csrfToken, saves, '/api/qb/config', 'qb');
    await verifyConfig(base, headers, record.csrfToken, proxySaves, '/api/proxy', 'proxy');
    const create = (credentials, body) => fetch(`${base}/api/bases`, { method: 'POST', headers: credentials, body });
    const writeHeaders = { ...headers, Origin: base, 'X-CSRF-Token': record.csrfToken };
    const legacy = { id: 'legacy', name: '旧目录', path: 'relative', layout: '', isDefault: false };
    const current = { id: 'current', name: '原名', root: path.join(__dirname, 'media'), layout: '', isDefault: true, createdAt: '123' };
    store.data.paths.push(legacy, { ...current });
    const renamed = await fetch(`${base}/api/paths/current`, {
      method: 'PUT', headers: writeHeaders, body: JSON.stringify({ name: '新名' }),
    });
    const expected = { ...current, name: '新名' };
    assert.equal(renamed.status, 200);
    assert.deepEqual(await renamed.json(), { ok: true, path: expected });
    assert.deepEqual(await (await fetch(`${base}/api/paths`, { headers })).json(), { paths: [legacy, expected] });
    for (const [credentials, status, code] of [
      [{}, 401, 'AUTH_REQUIRED'],
      [headers, 403, 'CSRF_FAILED'],
      [{ ...writeHeaders, Origin: 'https://other.example.test' }, 403, 'INVALID_ORIGIN'],
      [writeHeaders, 403, 'BASES_BUILTIN'],
    ]) {
      const res = await create(credentials, '{');
      assert.strictEqual(res.status, status);
      assert.strictEqual((await res.json()).code, code);
      const wrongMethod = await fetch(`${base}/api/bases/unknown`, {
        method: 'POST', headers: credentials, body: '{',
      });
      assert.strictEqual(wrongMethod.status, status);
      assert.strictEqual((await wrongMethod.json()).code, code);
    }
    for (const [resource, code] of [['bases', 'BASE_NOT_FOUND'], ['paths', 'PATH_NOT_FOUND']]) {
      const missing = await fetch(`${base}/api/${resource}/missing`, { headers });
      assert.strictEqual(missing.status, 404);
      assert.strictEqual((await missing.json()).code, code);
    }
    allowCustomBases = true;
    assert.strictEqual((await create(writeHeaders, '{')).status, 400);
    assert.deepStrictEqual(createdBases, []);
    const site = { name: 'Test', url: 'https://example.test', note: '' };
    const created = await create(writeHeaders, JSON.stringify(site));
    assert.strictEqual(created.status, 201);
    assert.deepStrictEqual(await created.json(), { ok: true, base: { ...site, id: 'b_test', createdAt: 1 } });
    assert.deepStrictEqual(createdBases, [site]);
    const custom = { ...site, id: 'custom', note: '保留备注', extension: { flag: false } };
    store.data.bases.push({ ...custom });
    store.data.subs.push({ id: 'linked', baseId: custom.id, path: '/rss', enabled: false });
    const editSite = (body) => fetch(`${base}/api/bases/custom`, {
      method: 'PUT', headers: writeHeaders, body: JSON.stringify(body),
    });
    const invalidSite = await editSite({ url: 'file:///invalid' });
    assert.equal(invalidSite.status, 400);
    assert.equal((await invalidSite.json()).code, 'BAD_URL');
    const changed = { ...custom, url: 'https://changed.example.test' };
    for (const affected of [1, 0]) {
      const result = await editSite({ url: changed.url });
      assert.equal(result.status, 200);
      assert.deepEqual(await result.json(), { ok: true, base: changed, affected });
    }
    const listed = await fetch(`${base}/api/bases`, { headers });
    assert.deepEqual((await listed.json()).bases.find((item) => item.id === custom.id), changed);
    assert.equal(store.data.subs.find((item) => item.id === 'linked').url, `${changed.url}/rss`);
    await verifyProxyTest(base, headers, record.csrfToken, proxyTests);
    await verifyQbJson(base, headers, record.csrfToken, inputs, qbFailures);
    await verifyUpdates(base, headers, record.csrfToken, () => releaseCalls, failures);
    const state = (extra) => fetch(`${base}/api/state`, { headers: { ...headers, ...extra } });
    const conditional = { 'If-None-Match': '"rev-1"', 'X-AniRSS-Poll': '1' };
    const anonymous = await fetch(`${base}/api/state`, { headers: conditional });
    assert.strictEqual(anonymous.status, 401);
    assert.strictEqual(anonymous.headers.get('etag'), null);
    assert.strictEqual(checks, 0);
    const hit = await state(conditional);
    assert.strictEqual(hit.status, 304);
    const snapshot = JSON.parse(JSON.stringify(isolated.state()));
    assert.deepEqual(JSON.parse(serializers.get('/api/state')(snapshot)), snapshot);
    snapshot.qb.lastTest = historical.qb.lastTest;
    snapshot.extras[0].qb = historical.extras[0].qb;
    assert.deepEqual(JSON.parse(serializers.get('/api/state')(snapshot)), snapshot);
    assert.strictEqual(hit.headers.get('etag'), '"rev-1"');
    assert.strictEqual(hit.headers.get('vary'), 'Accept-Encoding');
    assert.strictEqual(hit.headers.get('content-encoding'), null);
    assert.strictEqual(await hit.text(), '');
    assert.strictEqual(builds, 0);
    for (const encoding of ['identity', 'gzip']) {
      const response = await state({ 'Accept-Encoding': encoding });
      assert.strictEqual(response.status, 200);
      checkHeaders(response);
      assert.strictEqual(response.headers.get('etag'), '"rev-1"');
      assert.strictEqual(response.headers.get('vary'), 'Accept-Encoding');
      assert.strictEqual(response.headers.get('content-encoding'), encoding === 'gzip' ? 'gzip' : null);
      assert.deepStrictEqual(await response.json(), { revision: 1, builds: 1 });
    }
    revision++;
    const refreshed = await state(conditional);
    assert.strictEqual(refreshed.status, 200);
    assert.strictEqual(refreshed.headers.get('etag'), '"rev-2"');
    assert.deepStrictEqual(await refreshed.json(), { revision: 2, builds: 2 });
    for (const key of ['bases', 'paths']) {
      const url = `${base}/api/${key}`;
      assert.strictEqual((await fetch(url)).status, 401);
      const response = await fetch(url, { headers });
      assert.strictEqual(response.status, 200);
      assert.deepStrictEqual(await response.json(), { [key]: store.data[key] });
    }
    record.lastActiveAt -= 60000;
    const previous = record.lastActiveAt;
    const poll = await logs({ ...headers, 'x-anirss-poll': '1' });
    assert.strictEqual(poll.status, 200);
    assert.deepStrictEqual(await poll.json(), { logs: store.data.logs });
    assert.strictEqual(record.lastActiveAt, previous);
    assert.strictEqual((await logs(headers)).status, 200);
    assert.ok(record.lastActiveAt > previous);
    assert.strictEqual(reads, 2);
    await verifyListeners(context, headers, record.csrfToken, password);
    assert.strictEqual(reads, 7);
    const stale = auth.createSession();
    stale.record.lastActiveAt = Date.now() - stale.record.idleMs;
    const expired = await fetch(`${base}/api/unknown`, {
      headers: { Cookie: `${COOKIE_SESSION}=${stale.rawToken}` },
    });
    assert.strictEqual(expired.status, 401);
    assert.strictEqual((await expired.json()).code, 'AUTH_REQUIRED');
    assert.ok(!auth.sessions.has(stale.record.idHash));
    record.lastActiveAt = Date.now() - record.idleMs;
    await denied(headers);
    assert.ok(!auth.sessions.has(record.idHash));
    const second = auth.createSession();
    second.record.expiresAt = Date.now();
    await denied({ Cookie: `${COOKIE_SESSION}=${second.rawToken}` });
    assert.ok(!auth.sessions.has(second.record.idHash));
    const active = auth.createSession();
    const oldCookie = { Cookie: `${COOKIE_SESSION}=${active.rawToken}` };
    assert.strictEqual((await logs(oldCookie)).status, 200);
    await verifyCli(auth, () => denied(oldCookie));
  } finally {
    await api.close();
    auth.flushSessions();
    store.flush();
  }
}

async function verifyWorker() {
  const { renameWithRegex } = require('./server/media-rename-regex');
  const exits = [];
  const track = (worker) => exits.push(new Promise((resolve) => worker.once('exit', resolve)));
  process.on('worker', track);
  try {
    const rename = () => renameWithRegex(['Show-01.mkv'], { find: 'Show', replacement: 'Series' });
    const slow = renameWithRegex([`${'a'.repeat(40)}!.mkv`], { find: '^(a+)+$', replacement: '' });
    const timeout = assert.rejects(slow, { code: 'MEDIA_REGEX_TIMEOUT' });
    const fast = rename();
    assert.throws(rename, { code: 'MEDIA_REGEX_BUSY', status: 429 });
    assert.deepStrictEqual(await fast, ['Series-01.mkv']);
    await timeout;
    assert.strictEqual(exits.length, 2);
    await Promise.all(exits);
    // 等两个 Worker 完全退出后，两个并发名额都应可再次使用。
    assert.deepStrictEqual(await Promise.all([rename(), rename()]), [['Series-01.mkv'], ['Series-01.mkv']]);
    assert.strictEqual(exits.length, 4);
    await Promise.all(exits);
    assert.deepStrictEqual(await renameWithRegex(['a.MKV', 'b.mkv'], {
      find: 'mkv', replacement: 'mp4', part: 'extension', caseSensitive: true,
    }), ['a.MKV', 'b.mp4']);
    await assert.rejects(renameWithRegex(['a.mkv'], { find: '[', replacement: '' }), { code: 'MEDIA_REGEX_INVALID' });
    await Promise.all(exits);
    assert.deepStrictEqual(await renameWithRegex(['a', 'aa'], {
      find: 'a', replacement: '字'.repeat(85), part: 'full', matchAll: true,
    }), ['字'.repeat(85), null]);
  } finally {
    process.off('worker', track);
  }
}

async function buildAndTest() {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'anirss-pilot-'));
  try {
    const { bundleServer } = require('./bundle-server');
    await bundleServer(cwd);
    const repeat = path.join(cwd, 'repeat');
    fs.mkdirSync(repeat);
    await bundleServer(repeat);
    for (const file of ['api.bundle.js', 'THIRD-PARTY.txt']) {
      assert(fs.readFileSync(path.join(cwd, file)).equals(fs.readFileSync(path.join(repeat, file))),
        `Non-reproducible bundle: ${file}`);
    }
    fs.rmSync(repeat, { recursive: true });
    assert.match(fs.readFileSync(path.join(cwd, 'THIRD-PARTY.txt'), 'utf8'), /fastify@5\./);
    fs.cpSync('app/server', path.join(cwd, 'server'), { recursive: true });
    fs.copyFileSync(__filename, path.join(cwd, 'verify.js'));
    execFileSync(process.execPath, ['--no-global-search-paths', 'verify.js', '--verify'], {
      cwd, stdio: 'inherit', timeout: 30000, env: { ...process.env, NODE_PATH: '', NODE_OPTIONS: '' },
    });
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

if (process.argv.includes('--verify')) {
  verifyResponseCoverage().then(verifyInjection).then(verify).then(verifySessions).then(verifyWorker).catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
} else {
  buildAndTest().catch((error) => { console.error(error); process.exitCode = 1; });
}
