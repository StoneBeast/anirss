#!/usr/bin/env node
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const urlmod = require('url');
const zlib = require('zlib');

const { Store } = require('./store');
const { Engine } = require('./engine');
const { createStateCache } = require('./state-cache');
const { readJson, BODY_LIMIT } = require('./json-body');
const { AuthManager } = require('./auth');
const { createUpdateChecker } = require('./updates');
const { startResetServer } = require('./control');
const { readNewPassword } = require('./password-input');
const { destroyAll: destroyAgents } = require('./agents');
const { browseMediaDirectories, previewMediaLibrary, applyMediaLibrary } = require('./media-library');
const { runMediaTool } = require('./media-tools');
const { getLibrary, normalizeLibraryPath, migrateLibraryPath, previewLibraryPaths, resolveSubscriptionDownload } = require('./library-paths');
const {
  APP_NAME, APP_VERSION, uid, nowMs, httpError, badRequest,
  normalizeBaseUrl, composeUrl, ALLOW_CUSTOM_BASES,
} = require('./util');

const SERVER_DIR = __dirname;
const APP_DIR = path.resolve(SERVER_DIR, '..');
const WWW = path.join(APP_DIR, 'www');
// 环境变量统一用 ANIRSS_*；同时兼容旧的 QBRSS_*（1.7.0 之前的部署脚本）
const env = (name) => process.env[`ANIRSS_${name}`] || process.env[`QBRSS_${name}`] || '';
const SOCKET = env('SOCKET') ||
  (process.env.TRIM_APPDEST ? path.join(process.env.TRIM_APPDEST, 'app.sock') : '');
const IS_FNOS = !!(process.env.TRIM_APPDEST || process.env.TRIM_SERVICE_PORT);
const checkForUpdates = createUpdateChecker();
const DATA_DIR = env('DATA') || process.env.TRIM_PKGVAR || path.join(APP_DIR, '..', 'data');
const PORT = env('PORT')
  ? Number(env('PORT'))
  : (Number(process.env.TRIM_SERVICE_PORT) || (SOCKET ? 0 : 8777));
const HOST = env('HOST') || (IS_FNOS ? '0.0.0.0' : '127.0.0.1');
const GATEWAY_PREFIX = `/app/${process.env.TRIM_APPNAME || APP_NAME}`;

/** 1.7.0 起应用 id 由 qbrss 改为 anirss；首次启动时把旧目录的数据搬过来 */
function migrateLegacyData(dir) {
  if (fs.existsSync(path.join(dir, 'config.json')) || fs.existsSync(path.join(dir, 'sessions.json'))) return;
  const candidates = [
    process.env.QBRSS_DATA || '',
    '/var/apps/qbrss/var',
    path.join(APP_DIR, '..', '..', 'qbrss', 'data'),
  ].filter(Boolean);
  for (const from of candidates) {
    try {
      if (!fs.existsSync(path.join(from, 'config.json'))) continue;
      fs.mkdirSync(dir, { recursive: true });
      fs.cpSync(from, dir, { recursive: true, force: false, errorOnExist: false });
      console.log(`[anirss] 已从旧数据目录迁移：${from} -> ${dir}`);
      return;
    } catch (e) {
      console.error(`[anirss] 迁移旧数据失败（${from}）：${e.message}`);
    }
  }
}

let store;
let engine;
let auth;
let nextApi;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

const SERVER_TIMEOUTS = {
  headersTimeout: 20 * 1000,
  keepAliveTimeout: 30 * 1000,
  requestTimeout: 120 * 1000,
  connectionsCheckingInterval: 10 * 1000,
};

function baseHeaders(extra) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    ...(extra || {}),
  };
}

function sendJson(res, status, obj, extraHeaders) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, baseHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    ...(extraHeaders || {}),
  }));
  res.end(body);
}

function sendBuffer(res, status, buffer, type, extraHeaders) {
  res.writeHead(status, baseHeaders({
    'Content-Type': type || 'application/octet-stream',
    'Content-Length': buffer.length,
    ...(extraHeaders || {}),
  }));
  res.end(buffer);
}

function acceptsGzip(req) {
  return /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
}

let readState;

function stateCacheResponse(req, res) {
  const gzip = acceptsGzip(req);
  const { etag, body } = readState(req.headers['if-none-match'], gzip);
  if (body === null) {
    res.writeHead(304, { ETag: etag, Vary: 'Accept-Encoding' });
    return res.end();
  }
  return sendBuffer(res, 200, body, 'application/json; charset=utf-8', {
    ETag: etag,
    Vary: 'Accept-Encoding',
    ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
  });
}

/** 大 JSON 响应（/api/state 等）：客户端支持时 gzip 传输，体积降到 1/5 左右 */
function sendJsonGz(req, res, status, obj, extraHeaders) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Accept-Encoding',
    ...(extraHeaders || {}),
  };
  if (acceptsGzip(req)) {
    const gz = zlib.gzipSync(body, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = gz.length;
    res.writeHead(status, baseHeaders(headers));
    return res.end(gz);
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, baseHeaders(headers));
  return res.end(body);
}

// 静态文件内存缓存：stat 校验 mtime/size 未变就直接复用，
// 文本资源额外预压缩一份 gzip；配合 ETag 让浏览器滚动更新时只走 304。
const STATIC_CACHE = new Map();
const GZIP_LEVEL = 6;

function staticEtag(st) {
  return `W/"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
}

function isCompressibleType(type) {
  return /^(text\/|application\/(javascript|json))/.test(type) || type === 'image/svg+xml';
}

function respondStatic(req, res, cached) {
  const inm = req.headers['if-none-match'];
  if (inm && String(inm).split(/\s*,\s*/).includes(cached.etag)) {
    res.writeHead(304, { ETag: cached.etag, Vary: 'Accept-Encoding' });
    return res.end();
  }
  const canGzip = cached.gzip && acceptsGzip(req);
  const body = canGzip ? cached.gzip : cached.buf;
  res.writeHead(200, baseHeaders({
    'Content-Type': cached.contentType,
    'Content-Length': body.length,
    ETag: cached.etag,
    Vary: 'Accept-Encoding',
    'Cache-Control': cached.isHtml ? 'no-store' : 'no-cache',
    ...(canGzip ? { 'Content-Encoding': 'gzip' } : {}),
    ...(cached.isHtml ? { 'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY' } : {}),
  }));
  res.end(body);
}

function serveStatic(req, res, pathname) {
  let rel = String(pathname || '/').replace(/^\/+/, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const full = path.resolve(WWW, rel);
  if (full !== WWW && !full.startsWith(WWW + path.sep)) {
    return sendJson(res, 404, { error: 'Not found' });
  }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return sendJson(res, 404, { error: 'Not found' });
    const etag = staticEtag(st);
    const cached = STATIC_CACHE.get(rel);
    if (cached && cached.etag === etag) return respondStatic(req, res, cached);
    fs.readFile(full, (readErr, data) => {
      if (readErr) return sendJson(res, 500, { error: '读取静态文件失败' });
      const ext = path.extname(full).toLowerCase();
      const contentType = MIME[ext] || 'application/octet-stream';
      const entry = {
        etag,
        buf: data,
        contentType,
        isHtml: ext === '.html',
        gzip: isCompressibleType(contentType) ? zlib.gzipSync(data, { level: GZIP_LEVEL }) : null,
      };
      STATIC_CACHE.set(rel, entry);
      respondStatic(req, res, entry);
    });
  });
}

function normalizeBaseBody(body, existing) {
  const src = body || {};
  const name = String(src.name !== undefined ? src.name : existing ? existing.name : '').trim();
  const url = normalizeBaseUrl(src.url !== undefined ? src.url : existing ? existing.url : '');
  const note = String(src.note !== undefined ? src.note : existing ? existing.note : '').trim().slice(0, 300);
  if (!name) throw badRequest('请填写站点名称', 'EMPTY_BASE_NAME');
  if (name.length > 60) throw badRequest('站点名称不能超过 60 个字符', 'BASE_NAME_TOO_LONG');
  if (!url) throw badRequest('请填写站点基础地址', 'EMPTY_BASE_URL');
  return { name, url, note };
}

function requireCustomBases() {
  if (!ALLOW_CUSTOM_BASES) {
    throw httpError(403, '站点为应用内置（蜜柑计划 / 蜜柑计划(境外)），暂不支持添加、修改或删除', 'BASES_BUILTIN');
  }
}

function createBase(body) {
  const norm = normalizeBaseBody(body, null);
  const item = { id: uid('b_'), ...norm, createdAt: nowMs() };
  engine.data.bases.push(item);
  store.save();
  engine.log('info', `新增站点「${item.name}」：${item.url}`);
  return item;
}

function findBase(id) {
  const base = engine.data.bases.find((b) => b.id === id);
  if (!base) throw httpError(404, '站点不存在', 'BASE_NOT_FOUND');
  return base;
}

function deleteBase(base) {
  const { id } = base;
  const used = engine.data.subs.filter((s) => s.baseId === id).length;
  if (used > 0) {
    throw httpError(409, `有 ${used} 个追番正在使用该站点，请先修改或删除这些追番`, 'BASE_IN_USE');
  }
  engine.data.bases = engine.data.bases.filter((b) => b.id !== id);
  store.save();
  engine.log('info', `删除站点「${base.name}」`);
}

function updateBase(base, body) {
  const id = base.id;
  const norm = normalizeBaseBody(body, base);
  const urlChanged = norm.url !== base.url;
  Object.assign(base, norm);
  let affected = 0;
  if (urlChanged) {
    for (const sub of engine.data.subs) {
      if (sub.baseId === id && sub.path && !/^https?:\/\//i.test(sub.path)) {
        sub.url = composeUrl(base.url, sub.path);
        sub.needsSeed = true;
        sub.lastCheck = null;
        sub.updatedAt = nowMs();
        engine.cache.delete(sub.id);
        affected++;
      }
    }
  }
  store.save();
  engine.log('info', `更新站点「${base.name}」${affected ? `，同步 ${affected} 个追番地址` : ''}`);
  return { ok: true, base, affected };
}

function findPath(id) {
  const item = engine.data.paths.find((p) => p.id === id);
  if (!item) throw httpError(404, '媒体库预设不存在', 'PATH_NOT_FOUND');
  return item;
}

function updatePath(item, body) {
  const { id } = item;
  const norm = normalizePathBody(body, item);
  if (norm.layout !== item.layout || norm.root !== item.root) {
    for (const sub of engine.data.subs.filter((s) => s.libraryId === id && !s.savePath)) {
      try {
        resolveSubscriptionDownload(norm, sub);
      } catch (error) {
        throw badRequest(`追番「${sub.name}」无法使用修改后的下载目录。${error.message}`);
      }
    }
  }
  Object.assign(item, norm);
  delete item.path;
  store.save();
  return item;
}

function deletePath(item) {
  const { id } = item;
  if (item.root && engine.data.subs.some((sub) => sub.libraryId === id)) {
    throw httpError(409, '还有追番正在使用这个媒体库，请先调整相关追番的设置', 'MEDIA_LIBRARY_IN_USE');
  }
  engine.data.paths = engine.data.paths.filter((p) => p.id !== id);
  store.save();
}

function createPath(body) {
  const norm = normalizePathBody(body, null);
  const item = { id: uid('p_'), ...norm, isDefault: false, createdAt: nowMs() };
  engine.data.paths.push(item);
  store.save();
  engine.log('info', `新增媒体库预设「${item.name}」：${item.root}`);
  return item;
}

function setDefaultDownload({ libraryId }) {
  if (typeof libraryId !== 'string') throw badRequest('请选择默认下载目录');
  if (libraryId) getLibrary(engine.data.paths, libraryId);
  for (const preset of engine.data.paths) preset.isDefault = preset.id === libraryId;
  store.save();
  return { libraryId };
}

function normalizePathBody(body, existing) {
  const src = body || {};
  const name = String(src.name !== undefined ? src.name : existing ? existing.name : '').trim();
  if (!name) throw badRequest('请填写媒体库预设名称', 'EMPTY_PATH_NAME');
  if (name.length > 60) throw badRequest('媒体库预设名称不能超过 60 个字符', 'PATH_NAME_TOO_LONG');
  const directory = src.root === undefined && src.path !== undefined
    ? migrateLibraryPath(src)
    : normalizeLibraryPath(src, existing);
  return { name, ...directory };
}

function manageMediaTool(action, apply, body) {
  const library = body.libraryId ? getLibrary(engine.data.paths, body.libraryId) : null;
  return runMediaTool(action, apply, body, engine.extras.publicHardlinkConfig(), library);
}

function manageMediaLibrary(body, apply) {
  const config = engine.extras.publicHardlinkConfig();
  const manage = apply ? applyMediaLibrary : previewMediaLibrary;
  const library = body?.libraryId ? getLibrary(engine.data.paths, body.libraryId) : null;
  return manage(body, config, library);
}

function resolveMediaPaths(body) {
  return previewLibraryPaths(getLibrary(engine.data.paths, body?.libraryId), body);
}

function listMediaDirectories(body) {
  const authorizedPaths = IS_FNOS ? (process.env.TRIM_DATA_ACCESSIBLE_PATHS || '').split(path.delimiter).filter(Boolean) : null;
  return browseMediaDirectories(body?.path ?? '', authorizedPaths);
}

function readPublicSubs() {
  return engine.data.subs.map((sub) => engine.publicSub(sub));
}

async function handleApi(req, res, pathname, query, ctx) {
  const method = req.method || 'GET';
  const isWrite = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(method);

  // ---------- 显式匿名入口 ----------

  if (pathname === '/api/health' && method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      app: APP_NAME,
      version: APP_VERSION,
      uptime: Math.round(process.uptime()),
      socket: !!SOCKET,
      port: PORT || null,
    });
  }

  if (pathname === '/api/auth/status' && method === 'GET') {
    const status = auth.statusPayload(req, ctx);
    const extra = status.setCookies.length ? { 'Set-Cookie': status.setCookies } : {};
    return sendJson(res, 200, status.body, extra);
  }

  if (pathname === '/api/auth/setup' && method === 'POST') {
    auth.verifyWriteRequest(req, ctx, { requirePreCsrf: true });
    const body = await readJson(req, 4096);
    const created = await auth.setup(body, ctx);
    const setCookies = [
      auth.sessionCookieHeader(created.rawToken, created.record, ctx),
      auth.bypassPausedCookieHeader(false, ctx),
    ];
    return sendJson(res, 201, {
      ok: true,
      username: created.username,
      sessionType: created.record.type,
      csrfToken: created.record.csrfToken,
      security: auth.publicSecurity(ctx, created.record),
    }, { 'Set-Cookie': setCookies });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    auth.verifyWriteRequest(req, ctx, { requirePreCsrf: true });
    const body = await readJson(req, 4096);
    const logged = await auth.login(body, ctx);
    const setCookies = [
      auth.sessionCookieHeader(logged.rawToken, logged.record, ctx),
      auth.bypassPausedCookieHeader(false, ctx),
    ];
    return sendJson(res, 200, {
      ok: true,
      username: logged.username,
      sessionType: logged.record.type,
      csrfToken: logged.record.csrfToken,
      security: auth.publicSecurity(ctx),
    }, { 'Set-Cookie': setCookies });
  }

  if (pathname === '/api/auth/recover' && method === 'POST') {
    auth.verifyWriteRequest(req, ctx, { requirePreCsrf: true });
    const body = await readJson(req, 4096);
    await auth.recoverPassword(body, ctx);
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': [auth.clearSessionCookieHeader(ctx), auth.bypassPausedCookieHeader(true, ctx)],
    });
  }

  if (pathname === '/api/auth/bypass' && method === 'POST') {
    auth.verifyWriteRequest(req, ctx, { requirePreCsrf: true });
    const logged = auth.bypassLogin(ctx);
    const setCookies = [
      auth.sessionCookieHeader(logged.rawToken, logged.record, ctx),
      auth.bypassPausedCookieHeader(false, ctx),
    ];
    return sendJson(res, 200, {
      ok: true,
      username: logged.username,
      sessionType: logged.record.type,
      csrfToken: logged.record.csrfToken,
    }, { 'Set-Cookie': setCookies });
  }

  // ---------- 强制鉴权门禁 ----------

  if (auth.isCorrupt()) {
    return sendJson(res, 503, { error: auth.corruptMessage(), code: 'AUTH_CORRUPT' });
  }
  if (!auth.isInitialized()) {
    return sendJson(res, 401, { error: '请先设置管理员密码', code: 'AUTH_SETUP_REQUIRED' });
  }

  const isPoll = req.headers['x-anirss-poll'] === '1';
  const authResult = auth.authenticateRequest(req, ctx, { isPoll });
  if (!authResult.ok || !authResult.session) {
    return sendJson(res, 401, { error: '请先登录', code: 'AUTH_REQUIRED' });
  }

  const { session, idHash } = authResult;
  if (isWrite) {
    auth.verifyWriteRequest(req, ctx, { session });
  }

  // ---------- 已登录鉴权管理接口 ----------

  if (pathname === '/api/auth/logout' && method === 'POST') {
    const out = auth.logout(idHash, session);
    const setCookies = [auth.clearSessionCookieHeader(ctx)];
    if (out.pauseBypass) {
      setCookies.push(auth.bypassPausedCookieHeader(true, ctx));
    }
    return sendJson(res, 200, { ok: true, pauseBypass: out.pauseBypass }, { 'Set-Cookie': setCookies });
  }

  if (pathname === '/api/auth/security' && method === 'GET') {
    return sendJson(res, 200, { ok: true, security: auth.publicSecurity(ctx, session) });
  }

  if (pathname === '/api/auth/recovery-code' && method === 'POST') {
    const body = await readJson(req, 4096);
    const recoveryCode = await auth.generateRecoveryCode(body, ctx, idHash);
    return sendJson(res, 200, { ok: true, recoveryCode, security: auth.publicSecurity(ctx) });
  }

  if (pathname === '/api/auth/password' && method === 'PUT') {
    const body = await readJson(req, 4096);
    const updated = await auth.changePassword(body, ctx);
    const setCookies = [
      auth.sessionCookieHeader(updated.rawToken, updated.record, ctx),
      auth.bypassPausedCookieHeader(false, ctx),
    ];
    return sendJson(res, 200, {
      ok: true,
      username: updated.username,
      sessionType: updated.record.type,
      csrfToken: updated.record.csrfToken,
      security: auth.publicSecurity(ctx, updated.record),
    }, { 'Set-Cookie': setCookies });
  }

  if (pathname === '/api/auth/logout-all' && method === 'POST') {
    const body = await readJson(req, 4096);
    const out = await auth.revokeAllSessions(body, ctx);
    const setCookies = [auth.clearSessionCookieHeader(ctx)];
    if (session.type === 'bypass') {
      setCookies.push(auth.bypassPausedCookieHeader(true, ctx));
    }
    return sendJson(res, 200, { ok: true, ...out }, { 'Set-Cookie': setCookies });
  }

  if (pathname === '/api/auth/security' && method === 'PUT') {
    const body = await readJson(req, 16384);
    const security = await auth.updateSecuritySettings(body, ctx);
    return sendJson(res, 200, { ok: true, security });
  }

  if (pathname === '/api/state' && method === 'GET') {
    // 前端每 12 秒轮询：内容没变时用 ETag 返回 304，跳过全量重建、序列化与传输
    return stateCacheResponse(req, res);
  }

  if (pathname === '/api/updates/check' && method === 'POST') {
    return sendJson(res, 200, await checkForUpdates());
  }

  if (pathname === '/api/qb/test' && method === 'POST') {
    const body = await readJson(req);
    const result = await engine.testQb(body);
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/qb/config' && method === 'PUT') {
    const body = await readJson(req);
    return sendJson(res, 200, { ok: true, qb: engine.saveQb(body) });
  }

  if (pathname === '/api/qb/status' && method === 'GET') {
    const force = query.force === '1' || query.force === 'true';
    return sendJson(res, 200, await engine.qbStatus(force));
  }

  if (pathname === '/api/proxy' && method === 'PUT') {
    const body = await readJson(req);
    return sendJson(res, 200, { ok: true, proxy: engine.saveProxy(body) });
  }

  if (pathname === '/api/proxy/test' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 200, await engine.testProxy(body));
  }

  const coverMatch = pathname.match(/^\/api\/cover\/([^/]+)$/);
  if (coverMatch && method === 'GET') {
    const item = await engine.getCover(coverMatch[1]);
    return sendBuffer(res, 200, item.buffer, item.contentType, {
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': 'sandbox',
    });
  }

  if (pathname === '/api/image' && method === 'GET') {
    const item = await engine.fetchImage(query.url);
    return sendBuffer(res, 200, item.buffer, item.contentType, {
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': 'sandbox',
    });
  }

  if (pathname === '/api/search' && method === 'GET') {
    return sendJson(res, 200, {
      ok: true,
      ...(await engine.searchBangumi({
        q: query.q,
        baseId: query.baseId,
        limit: query.limit,
        phase: query.phase,
      })),
    });
  }

  if (pathname === '/api/extras' && method === 'GET') {
    return sendJson(res, 200, { extras: engine.extras.extrasPublic() });
  }

  if (pathname === '/api/extras' && method === 'POST') {
    const body = await readJson(req);
    const extra = await engine.extras.addExtra(body);
    return sendJson(res, 201, { ok: true, extra });
  }

  if (pathname === '/api/extras/upload' && method === 'POST') {
    const body = await readJson(req, 12 * 1024 * 1024);
    const extra = await engine.extras.addExtraFile(body);
    return sendJson(res, 201, { ok: true, extra });
  }

  if (pathname === '/api/extras/preview-paths' && method === 'POST') {
    return sendJson(res, 200, engine.extras.previewPaths(await readJson(req)));
  }

  if (pathname === '/api/extras/status' && method === 'POST') {
    return sendJson(res, 200, await engine.extras.extrasStatus());
  }

  if (pathname === '/api/hardlink' && method === 'PUT') {
    const body = await readJson(req);
    return sendJson(res, 200, { ok: true, hardlink: engine.extras.saveHardlink(body) });
  }
  if (pathname === '/api/hardlink/probe' && method === 'GET') {
    return sendJson(res, 200, { ok: true, probe: engine.extras.probeHardlinkPath(query.path) });
  }

  if (method === 'POST' && (pathname === '/api/media-library/preview' || pathname === '/api/media-library/apply')) {
    const body = await readJson(req);
    return sendJson(res, 200, await manageMediaLibrary(body, pathname.endsWith('/apply')));
  }

  if (method === 'POST' && pathname === '/api/media-library/resolve') {
    const body = await readJson(req);
    return sendJson(res, 200, resolveMediaPaths(body));
  }

  const mediaTool = pathname.match(/^\/api\/media-library\/(subtitles|rename)\/(preview|apply)$/);
  if (method === 'POST' && mediaTool) {
    const [action, operation] = mediaTool.slice(1);
    const body = await readJson(req, action === 'subtitles' ? 12 * 1024 * 1024 : BODY_LIMIT);
    return sendJson(res, 200, await manageMediaTool(action, operation === 'apply', body));
  }

  if (method === 'POST' && pathname === '/api/media-library/directories') {
    const body = await readJson(req);
    return sendJson(res, 200, await listMediaDirectories(body));
  }

  const extraHardlinkMatch = pathname.match(/^\/api\/extras\/([^/]+)\/hardlink$/);
  if (extraHardlinkMatch && method === 'POST') {
    return sendJson(res, 200, await engine.extras.linkExtra(extraHardlinkMatch[1]));
  }
  if (extraHardlinkMatch && method === 'PUT') {
    const body = await readJson(req);
    return sendJson(res, 200, { ok: true, extra: engine.extras.updateExtraHardlink(extraHardlinkMatch[1], body) });
  }

  // 外挂字幕库：批量上传（文件/压缩包 base64）、链接自动抓取、删除
  const extraSubsUploadMatch = pathname.match(/^\/api\/extras\/([^/]+)\/subs\/upload$/);
  if (extraSubsUploadMatch && method === 'POST') {
    const body = await readJson(req, 64 * 1024 * 1024);
    return sendJson(res, 200, await engine.extras.addExtraSubsUpload(extraSubsUploadMatch[1], body));
  }
  const extraSubsFetchMatch = pathname.match(/^\/api\/extras\/([^/]+)\/subs\/fetch$/);
  if (extraSubsFetchMatch && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 200, await engine.extras.addExtraSubsFromUrl(extraSubsFetchMatch[1], body));
  }
  const extraSubsMatch = pathname.match(/^\/api\/extras\/([^/]+)\/subs$/);
  if (extraSubsMatch && method === 'DELETE') {
    return sendJson(res, 200, engine.extras.removeExtraSubs(extraSubsMatch[1], {
      name: query.name || '',
      all: query.all === '1' || query.all === 'true',
    }));
  }

  const extraMatch = pathname.match(/^\/api\/extras\/([^/]+)$/);
  if (extraMatch && method === 'DELETE') {
    const result = await engine.extras.deleteExtra(extraMatch[1], {
      deleteTorrent: query.deleteTorrent === '1' || query.deleteTorrent === 'true',
      deleteFiles: query.deleteFiles === '1' || query.deleteFiles === 'true',
    });
    return sendJson(res, 200, result);
  }

  if (pathname === '/api/bases' && method === 'GET') {
    return sendJson(res, 200, { bases: engine.data.bases });
  }

  // 站点已内置（蜜柑计划 / 蜜柑计划(境外)），生产模式下禁止增删改；
  // 仅 dev/smoke/demo 显式设置 ANIRSS_DEV_ALLOW_CUSTOM_BASES=1 时临时放开。
  if ((method === 'POST' || method === 'PUT' || method === 'DELETE')
    && (pathname === '/api/bases' || /^\/api\/bases\/[^/]+$/.test(pathname))) {
    requireCustomBases();
  }

  if (pathname === '/api/bases' && method === 'POST') {
    return sendJson(res, 201, { ok: true, base: createBase(await readJson(req)) });
  }

  const baseMatch = pathname.match(/^\/api\/bases\/([^/]+)$/);
  if (baseMatch) {
    const id = baseMatch[1];
    const base = findBase(id);
    if (method === 'PUT') {
      return sendJson(res, 200, updateBase(base, await readJson(req)));
    }
    if (method === 'DELETE') {
      deleteBase(base);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/paths' && method === 'GET') {
    return sendJson(res, 200, { paths: engine.data.paths });
  }

  if (pathname === '/api/paths/default-download' && method === 'PUT') {
    return sendJson(res, 200, setDefaultDownload(await readJson(req)));
  }

  if (pathname === '/api/paths' && method === 'POST') {
    return sendJson(res, 201, { ok: true, path: createPath(await readJson(req)) });
  }

  const pathMatch = pathname.match(/^\/api\/paths\/([^/]+)$/);
  if (pathMatch) {
    const id = pathMatch[1];
    const item = findPath(id);
    if (method === 'PUT') {
      return sendJson(res, 200, { ok: true, path: updatePath(item, await readJson(req)) });
    }
    if (method === 'DELETE') {
      deletePath(item);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/subs' && method === 'GET') {
    return sendJson(res, 200, { subs: readPublicSubs() });
  }

  if (pathname === '/api/subs' && method === 'POST') {
    const body = await readJson(req);
    const result = await engine.createSub(body);
    return sendJson(res, 201, result);
  }

  const subAction = pathname.match(/^\/api\/subs\/([^/]+)\/(check|preview|reset|toggle|download|download-existing|meta|items|skip-item)$/);
  if (subAction) {
    const id = subAction[1];
    const action = subAction[2];
    const sub = engine.findSub(id);
    if (action === 'meta' && method === 'POST') {
      const result = await engine.refreshSubMeta(id, { throwOnError: true });
      return sendJson(res, 200, { ok: true, sub: result });
    }
    if (action === 'download-existing' && method === 'POST') {
      const result = await engine.downloadExisting(id);
      return sendJson(res, 200, result);
    }
    if (action === 'check' && method === 'POST') {
      const body = await readJson(req);
      const download = body.download === undefined ? true : !!body.download;
      const result = await engine.checkSub(sub, { download, includeExisting: body.includeExisting === true });
      return sendJson(res, 200, result);
    }
    if (action === 'preview' && method === 'POST') {
      const result = await engine.previewSub(id);
      return sendJson(res, 200, result);
    }
    if (action === 'reset' && method === 'POST') {
      return sendJson(res, 200, { ok: true, sub: engine.resetSub(id) });
    }
    if (action === 'toggle' && method === 'POST') {
      const body = await readJson(req);
      const enabled = body.enabled !== undefined ? !!body.enabled : sub.enabled === false;
      return sendJson(res, 200, { ok: true, sub: engine.toggleSub(id, enabled) });
    }
    if (action === 'download' && method === 'POST') {
      const body = await readJson(req);
      const record = await engine.downloadFromSub(id, body.key, { force: !!body.force });
      return sendJson(res, 200, { ok: record.status !== 'failed', record });
    }
    if (action === 'items' && method === 'GET') {
      return sendJson(res, 200, engine.getCachedItems(id));
    }
    if (action === 'skip-item' && method === 'PUT') {
      const { key, skipped } = (await readJson(req)) || {};
      const item = await engine.setSubItemSkipped(sub, key, skipped);
      return sendJson(res, 200, { item });
    }
  }

  const subMatch = pathname.match(/^\/api\/subs\/([^/]+)$/);
  if (subMatch) {
    const id = subMatch[1];
    engine.findSub(id);
    if (method === 'PUT') {
      const body = await readJson(req);
      return sendJson(res, 200, { ok: true, sub: engine.updateSub(id, body) });
    }
    if (method === 'DELETE') {
      engine.deleteSub(id);
      return sendJson(res, 200, { ok: true });
    }
  }

  if (pathname === '/api/guess-episode' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 200, { ok: true, ...engine.guessEpisodeTool(body.text) });
  }

  if (pathname === '/api/resolve' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 200, { ok: true, ...(await engine.resolveName(body)) });
  }

  if (pathname === '/api/preview' && method === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 200, await engine.previewInput(body));
  }

  if (pathname === '/api/check-all' && method === 'POST') {
    return sendJson(res, 202, { ok: true, ...engine.checkAll() });
  }

  if (pathname === '/api/downloads' && method === 'GET') {
    const limit = Math.min(1000, Math.max(1, Number(query.limit) || 200));
    return sendJsonGz(req, res, 200, { downloads: engine.downloadsPublic(limit) });
  }

  if (pathname === '/api/downloads' && method === 'DELETE') {
    return sendJson(res, 200, { ok: true, ...engine.clearDownloads() });
  }

  const retryMatch = pathname.match(/^\/api\/downloads\/([^/]+)\/retry$/);
  if (retryMatch && method === 'POST') {
    const record = await engine.retryDownload(retryMatch[1]);
    return sendJson(res, 200, { ok: record.status === 'ok', record });
  }

  const allowMatch = pathname.match(/^\/api\/downloads\/([^/]+)\/allow-redownload$/);
  if (allowMatch && method === 'POST') {
    return sendJson(res, 200, engine.allowRedownload(allowMatch[1]));
  }

  if (pathname === '/api/logs' && method === 'GET') {
    return sendJson(res, 200, { logs: engine.data.logs.slice(0, 200) });
  }

  if (pathname === '/api/export' && method === 'GET') {
    const data = Buffer.from(JSON.stringify(engine.exportConfig(), null, 2), 'utf8');
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return sendBuffer(res, 200, data, 'application/json; charset=utf-8', {
      'Content-Disposition': `attachment; filename="anirss-backup-${stamp}.json"`,
    });
  }

  if (pathname === '/api/import' && method === 'POST') {
    const body = await readJson(req, 12 * 1024 * 1024);
    return sendJson(res, 200, engine.importConfig(body));
  }

  throw httpError(404, `接口不存在：${method} ${pathname}`, 'API_NOT_FOUND');
}

function handleRequest(req, res, opts) {
  const isSocketGateway = !!(opts && opts.isSocketGateway);
  let pathname;
  let parsed;
  try {
    parsed = urlmod.parse(req.url, true);
    pathname = decodeURIComponent(parsed.pathname || '/');
  } catch {
    return sendJson(res, 400, { error: '无效的 URL' });
  }

  // 统一网关可能保留前缀，也可能已经剥离；两种都兼容
  let matchedGatewayPrefix = '';
  if (pathname === GATEWAY_PREFIX) {
    res.writeHead(302, { Location: `${GATEWAY_PREFIX}/` });
    return res.end();
  }
  if (pathname.startsWith(`${GATEWAY_PREFIX}/`)) {
    pathname = pathname.slice(GATEWAY_PREFIX.length);
    matchedGatewayPrefix = GATEWAY_PREFIX;
  } else if (isSocketGateway) {
    matchedGatewayPrefix = GATEWAY_PREFIX;
  }

  if (pathname.startsWith('/api/')) {
    const source = { isSocketGateway, gatewayPrefix: matchedGatewayPrefix };
    if (nextApi && nextApi.dispatch(req, res, pathname, source)) return;
    const ctx = auth.resolveContext(req, source);
    handleApi(req, res, pathname, parsed.query || {}, ctx)
      .catch((e) => {
        const status = Number(e && e.status) || 500;
        if (status >= 500) {
          engine.log('error', `${req.method} ${pathname} -> ${e.message}`);
          console.error(e && e.stack ? e.stack : e);
        }
        if (!res.headersSent) {
          const extra = e && e.retryAfter > 0 ? { 'Retry-After': String(e.retryAfter) } : {};
          sendJson(res, status, {
            error: e && e.message ? e.message : '服务器内部错误',
            code: (e && e.code) || (status >= 500 ? 'INTERNAL' : 'ERROR'),
            ...(e && e.retryAfter > 0 ? { retryAfter: e.retryAfter } : {}),
          }, extra);
        } else {
          res.end();
        }
      });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  return serveStatic(req, res, pathname);
}

async function runOfflineResetAuth(argv) {
  let username = '';
  let passwordFile = '';
  let fromStdin = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--username' && argv[i + 1]) username = argv[++i];
    else if (a === '--password-file' && argv[i + 1]) passwordFile = argv[++i];
    else if (a === '--password-stdin') fromStdin = true;
  }

  let newPassword = '';
  if (passwordFile) {
    const resolved = path.resolve(passwordFile);
    if (!fs.existsSync(resolved)) {
      throw new Error(`密码文件不存在：${resolved}`);
    }
    const st = fs.statSync(resolved);
    if (!st.isFile()) throw new Error(`路径不是普通文件：${resolved}`);
    if (process.platform !== 'win32' && (st.mode & 0o077) !== 0) {
      throw new Error(`密码文件权限过于宽松，请先执行 chmod 600 ${resolved}`);
    }
    newPassword = fs.readFileSync(resolved, 'utf8').split(/\r?\n/)[0];
  } else {
    newPassword = await readNewPassword({ fromStdin });
  }

  const out = await auth.resetPassword(newPassword, { username, source: '离线命令行' });
  console.log(`[anirss] 管理员密码已重置（用户：${out.username}），已吊销全部旧会话，现有追番、媒体库与已加密凭据保持不变。`);
}

function createHttpServer(handler) {
  const server = http.createServer({
    connectionsCheckingInterval: SERVER_TIMEOUTS.connectionsCheckingInterval,
  }, handler);
  server.headersTimeout = SERVER_TIMEOUTS.headersTimeout;
  server.keepAliveTimeout = SERVER_TIMEOUTS.keepAliveTimeout;
  server.requestTimeout = SERVER_TIMEOUTS.requestTimeout;
  return server;
}

async function start() {
  migrateLegacyData(DATA_DIR);
  store = new Store(path.join(DATA_DIR, 'config.json'));
  engine = new Engine(store);
  readState = createStateCache(engine);
  auth = new AuthManager(store, { logger: (level, msg) => engine.log(level, msg) });
  if (store.secretInfo && store.secretInfo.migratedFields.length) {
    const fieldText = store.secretInfo.migratedFields.join('、');
    console.log(`[anirss] 已将旧版明文凭据原子迁移为静态加密存储（${fieldText}）`);
    engine.log('info', `已将旧版明文凭据迁移为静态加密存储（${fieldText}）`);
  }

  if (process.argv.includes('--reset-auth')) {
    await runOfflineResetAuth(process.argv.slice(2));
    return;
  }

  // 在启动 HTTP 监听前完成环境变量管理员初始化，确保首个请求即看到已初始化状态
  await auth.initFromEnv();

  // 仅 Next 组装包配送 Fastify。缺包或初始化失败时在监听前退出。
  if (APP_NAME === 'anirss-next') {
    const { createDispatcher } = require('./api.bundle.js');
    nextApi = await createDispatcher({
      app: APP_NAME,
      version: APP_VERSION,
      port: PORT,
      socket: !!SOCKET,
      auth,
      resolveContext: (req, source) => auth.resolveContext(req, source),
      readState,
      getCover: (id) => engine.getCover(id),
      fetchImage: (url) => engine.fetchImage(url),
      manageMediaLibrary,
      manageMediaTool,
      readMediaSubtitleJson: (stream) => readJson(stream, 12 * 1024 * 1024),
      resolveMediaPaths,
      listMediaDirectories,
      exportConfig: () => engine.exportConfig(),
      importConfig: (body) => engine.importConfig(body),
      readImportJson: (stream) => readJson(stream, 12 * 1024 * 1024),
      readPublicSubs,
      readExtras: () => engine.extras.extrasPublic(),
      probeHardlinkPath: (target) => engine.extras.probeHardlinkPath(target),
      saveHardlink: (body) => engine.extras.saveHardlink(body),
      updateExtraHardlink: (id, body) => engine.extras.updateExtraHardlink(id, body),
      linkExtra: (id) => engine.extras.linkExtra(id),
      readTorrentJson: (stream) => readJson(stream, 12 * 1024 * 1024),
      readSubtitleJson: (stream) => readJson(stream, 64 * 1024 * 1024),
      uploadSubtitles: (id, body) => engine.extras.addExtraSubsUpload(id, body),
      fetchSubtitles: (id, body) => engine.extras.addExtraSubsFromUrl(id, body),
      removeSubtitles: (id, options) => engine.extras.removeExtraSubs(id, options),
      addMagnet: (body) => engine.extras.addExtra(body),
      addTorrentFile: (body) => engine.extras.addExtraFile(body),
      deleteExtra: (id, options) => engine.extras.deleteExtra(id, options),
      refreshExtras: () => engine.extras.extrasStatus(),
      previewExtraPaths: (body) => engine.extras.previewPaths(body),
      checkAll: () => engine.checkAll(),
      getCachedItems: (id) => engine.getCachedItems(id),
      createSub: (body) => engine.createSub(body),
      findSub: (id) => engine.findSub(id),
      setSubItemSkipped: (sub, key, skipped) => engine.setSubItemSkipped(sub, key, skipped),
      checkSub: (sub, options) => engine.checkSub(sub, options),
      previewSub: (id) => engine.previewSub(id),
      logSubPreviewFailure: (message) => engine.log('error', `POST /api/subs/:id/preview -> ${message}`),
      downloadFromSub: (id, key, options) => engine.downloadFromSub(id, key, options),
      downloadExisting: (id) => engine.downloadExisting(id),
      refreshSubMeta: (id, options) => engine.refreshSubMeta(id, options),
      resetSub: (id) => engine.resetSub(id),
      toggleSub: (id, enabled) => engine.toggleSub(id, enabled),
      updateSub: (id, body) => engine.updateSub(id, body),
      deleteSub: (id) => engine.deleteSub(id),
      readLogs: () => engine.data.logs,
      readBases: () => engine.data.bases,
      requireCustomBases,
      createBase,
      findBase,
      updateBase,
      deleteBase,
      findPath,
      updatePath,
      deletePath,
      createPath,
      setDefaultDownload,
      readPaths: () => engine.data.paths,
      resolveName: (input) => engine.resolveName(input),
      guessEpisode: (text) => engine.guessEpisodeTool(text),
      previewInput: (input) => engine.previewInput(input),
      logPreviewFailure: (message) => engine.log('error', `POST /api/preview -> ${message}`),
      searchBangumi: (input) => engine.searchBangumi(input),
      logSearchFailure: (message) => engine.log('error', `GET /api/search -> ${message}`),
      allowRedownload: (id) => engine.allowRedownload(id),
      retryDownload: (id) => engine.retryDownload(id),
      clearDownloads: () => engine.clearDownloads(),
      readDownloads: (limit) => engine.downloadsPublic(limit),
      qbStatus: (force) => engine.qbStatus(force),
      readJson,
      testProxy: (input) => engine.testProxy(input),
      saveProxy: (input) => engine.saveProxy(input),
      saveQb: (input) => engine.saveQb(input),
      testQb: (input) => engine.testQb(input),
      logQbFailure: (message) => engine.log('error', `POST /api/qb/test -> ${message}`),
      checkForUpdates,
      logUpdateFailure: (message) => engine.log('error', `POST /api/updates/check -> ${message}`),
    });
  }

  const servers = [];
  if (process.env.ANIRSS_PASSWORD_SOCKET) {
    try {
      const adminServer = await startResetServer(
        process.env.ANIRSS_PASSWORD_SOCKET,
        (password) => auth.resetPassword(password, { source: '容器终端' }),
      );
      adminServer.on('error', (err) => console.error(`[anirss] 容器终端重置监听异常：${err.message}`));
      servers.push(adminServer);
    } catch (err) {
      console.error(`[anirss] 无法启用容器终端重置：${err.message}`);
    }
  }
  const listen = (server, target, cb) => {
    const isTcp = target && typeof target === 'object';
    server.once('error', (e) => {
      console.error(`[anirss] 监听失败 ${typeof target === 'string' ? target : `${HOST}:${PORT}`}：${e.message}`);
      process.exitCode = 1;
      // fnOS 桌面入口现在是独立端口，端口占用时直接失败，避免“图标能开但浏览器打不开”
      if (IS_FNOS && isTcp) {
        setTimeout(() => process.exit(1), 50);
      }
    });
    server.listen(target, cb);
    servers.push(server);
    return server;
  };

  if (PORT) {
    const tcpServer = createHttpServer((req, res) => handleRequest(req, res, { isSocketGateway: false }));
    listen(tcpServer, { port: PORT, host: HOST }, () => {
      console.log(`[anirss] listening on http://${HOST}:${PORT}`);
      if (HOST === '0.0.0.0') {
        console.log(`[anirss] 浏览器访问：http://<NAS-IP>:${PORT}`);
      } else {
        console.log(`[anirss] 本机访问：http://127.0.0.1:${PORT}`);
      }
    });
  }

  if (SOCKET) {
    try {
      if (fs.existsSync(SOCKET)) fs.unlinkSync(SOCKET);
    } catch (e) {
      console.error(`[anirss] 无法清理旧 socket：${e.message}`);
    }
    const socketServer = createHttpServer((req, res) => handleRequest(req, res, { isSocketGateway: true }));
    listen(socketServer, SOCKET, () => {
      try { fs.chmodSync(SOCKET, 0o660); } catch { /* ignore */ }
      console.log(`[anirss] listening on ${SOCKET}`);
      console.log(`[anirss] gateway prefix ${GATEWAY_PREFIX}`);
    });
  }

  console.log(`[anirss] version ${APP_VERSION}`);
  console.log(`[anirss] data dir ${DATA_DIR}`);
  if (!auth.isCorrupt() && !auth.isInitialized()) {
    console.log('[anirss] 尚未设置管理员密码，请首次打开页面完成初始化（或使用 ANIRSS_AUTH_PASS 预置）。');
  }
  engine.start();
  engine.log('info', `HTTP 服务已启动（${SOCKET ? `socket ${SOCKET}` : `port ${PORT}`}）`);

  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    console.log(`[anirss] ${signal} received, shutting down`);
    engine.stop();
    store.flush();
    auth.flushSessions();
    destroyAgents();
    for (const s of servers) {
      try { s.close(); } catch { /* ignore */ }
    }
    if (nextApi) nextApi.close().catch((err) => console.error(`[anirss] 关闭 API 失败：${err.message}`));
    try {
      if (SOCKET && fs.existsSync(SOCKET)) fs.unlinkSync(SOCKET);
    } catch { /* ignore */ }
    setTimeout(() => process.exit(0), 300);
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  // 兜底：非常规退出路径（未捕获异常等）也别丢掉排队的配置写入
  process.on('exit', () => {
    store.flush();
    auth.flushSessions();
  });
}

start().catch((e) => {
  console.error(`[anirss] 启动失败：${e && e.message ? e.message : e}`);
  process.exit(1);
});
