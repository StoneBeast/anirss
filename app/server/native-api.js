// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.createNativeApi = createNativeApi;
const util = require('./util');
const json_body_1 = require('./json-body');
const http_response_1 = require('./http-response');
const { APP_NAME, APP_VERSION, httpError } = util;
function createNativeApi({ engine, auth, operations, readState, checkForUpdates, socket, port }) {
  const { requireCustomBases, createBase, findBase, deleteBase, updateBase, findPath, updatePath, deletePath, createPath, setDefaultDownload, manageMediaTool, manageMediaLibrary, resolveMediaPaths, listMediaDirectories, readPublicSubs } = operations;
  return async function handleApi(req, res, pathname, query, ctx) {
    const method = req.method || 'GET';
    const isWrite = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(method);
    // ---------- 显式匿名入口 ----------
    if (pathname === '/api/health' && method === 'GET') {
      return (0, http_response_1.sendJson)(res, 200, {
        ok: true,
        app: APP_NAME,
        version: APP_VERSION,
        uptime: Math.round(process.uptime()),
        socket,
        port: port || null,
      });
    }
    if (pathname === '/api/auth/status' && method === 'GET') {
      const status = auth.statusPayload(req, ctx);
      const extra = status.setCookies.length ? { 'Set-Cookie': status.setCookies } : {};
      return (0, http_response_1.sendJson)(res, 200, status.body, extra);
    }
    if (pathname === '/api/auth/setup' && method === 'POST') {
      auth.verifyWriteRequest(req, ctx, { requirePreCsrf: true });
      const body = await (0, json_body_1.readJson)(req, 4096);
      const created = await auth.setup(body, ctx);
      const setCookies = [
        auth.sessionCookieHeader(created.rawToken, created.record, ctx),
        auth.bypassPausedCookieHeader(false, ctx),
      ];
      return (0, http_response_1.sendJson)(res, 201, {
        ok: true,
        username: created.username,
        sessionType: created.record.type,
        csrfToken: created.record.csrfToken,
        security: auth.publicSecurity(ctx, created.record),
      }, { 'Set-Cookie': setCookies });
    }
    if (pathname === '/api/auth/login' && method === 'POST') {
      auth.verifyWriteRequest(req, ctx, { requirePreCsrf: true });
      const body = await (0, json_body_1.readJson)(req, 4096);
      const logged = await auth.login(body, ctx);
      const setCookies = [
        auth.sessionCookieHeader(logged.rawToken, logged.record, ctx),
        auth.bypassPausedCookieHeader(false, ctx),
      ];
      return (0, http_response_1.sendJson)(res, 200, {
        ok: true,
        username: logged.username,
        sessionType: logged.record.type,
        csrfToken: logged.record.csrfToken,
        security: auth.publicSecurity(ctx),
      }, { 'Set-Cookie': setCookies });
    }
    if (pathname === '/api/auth/recover' && method === 'POST') {
      auth.verifyWriteRequest(req, ctx, { requirePreCsrf: true });
      const body = await (0, json_body_1.readJson)(req, 4096);
      await auth.recoverPassword(body, ctx);
      return (0, http_response_1.sendJson)(res, 200, { ok: true }, {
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
      return (0, http_response_1.sendJson)(res, 200, {
        ok: true,
        username: logged.username,
        sessionType: logged.record.type,
        csrfToken: logged.record.csrfToken,
      }, { 'Set-Cookie': setCookies });
    }
    // ---------- 强制鉴权门禁 ----------
    if (auth.isCorrupt()) {
      return (0, http_response_1.sendJson)(res, 503, { error: auth.corruptMessage(), code: 'AUTH_CORRUPT' });
    }
    if (!auth.isInitialized()) {
      return (0, http_response_1.sendJson)(res, 401, { error: '请先设置管理员密码', code: 'AUTH_SETUP_REQUIRED' });
    }
    const isPoll = req.headers['x-anirss-poll'] === '1';
    const authResult = auth.authenticateRequest(req, ctx, { isPoll });
    if (!authResult.ok || !authResult.session) {
      return (0, http_response_1.sendJson)(res, 401, { error: '请先登录', code: 'AUTH_REQUIRED' });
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
      return (0, http_response_1.sendJson)(res, 200, { ok: true, pauseBypass: out.pauseBypass }, { 'Set-Cookie': setCookies });
    }
    if (pathname === '/api/auth/security' && method === 'GET') {
      return (0, http_response_1.sendJson)(res, 200, { ok: true, security: auth.publicSecurity(ctx, session) });
    }
    if (pathname === '/api/auth/recovery-code' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req, 4096);
      const recoveryCode = await auth.generateRecoveryCode(body, ctx, idHash);
      return (0, http_response_1.sendJson)(res, 200, { ok: true, recoveryCode, security: auth.publicSecurity(ctx) });
    }
    if (pathname === '/api/auth/password' && method === 'PUT') {
      const body = await (0, json_body_1.readJson)(req, 4096);
      const updated = await auth.changePassword(body, ctx);
      const setCookies = [
        auth.sessionCookieHeader(updated.rawToken, updated.record, ctx),
        auth.bypassPausedCookieHeader(false, ctx),
      ];
      return (0, http_response_1.sendJson)(res, 200, {
        ok: true,
        username: updated.username,
        sessionType: updated.record.type,
        csrfToken: updated.record.csrfToken,
        security: auth.publicSecurity(ctx, updated.record),
      }, { 'Set-Cookie': setCookies });
    }
    if (pathname === '/api/auth/logout-all' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req, 4096);
      const out = await auth.revokeAllSessions(body, ctx);
      const setCookies = [auth.clearSessionCookieHeader(ctx)];
      if (session.type === 'bypass') {
        setCookies.push(auth.bypassPausedCookieHeader(true, ctx));
      }
      return (0, http_response_1.sendJson)(res, 200, { ok: true, ...out }, { 'Set-Cookie': setCookies });
    }
    if (pathname === '/api/auth/security' && method === 'PUT') {
      const body = await (0, json_body_1.readJson)(req, 16384);
      const security = await auth.updateSecuritySettings(body, ctx);
      return (0, http_response_1.sendJson)(res, 200, { ok: true, security });
    }
    if (pathname === '/api/state' && method === 'GET') {
      // 前端每 12 秒轮询：内容没变时用 ETag 返回 304，跳过全量重建、序列化与传输
      return (0, http_response_1.stateCacheResponse)(req, res, readState);
    }
    if (pathname === '/api/updates/check' && method === 'POST') {
      return (0, http_response_1.sendJson)(res, 200, await checkForUpdates());
    }
    if (pathname === '/api/qb/test' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req);
      const result = await engine.testQb(body);
      return (0, http_response_1.sendJson)(res, 200, result);
    }
    if (pathname === '/api/qb/config' && method === 'PUT') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, { ok: true, qb: engine.saveQb(body) });
    }
    if (pathname === '/api/qb/status' && method === 'GET') {
      const force = query.force === '1' || query.force === 'true';
      return (0, http_response_1.sendJson)(res, 200, await engine.qbStatus(force));
    }
    if (pathname === '/api/proxy' && method === 'PUT') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, { ok: true, proxy: engine.saveProxy(body) });
    }
    if (pathname === '/api/proxy/test' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, await engine.testProxy(body));
    }
    const coverMatch = pathname.match(/^\/api\/cover\/([^/]+)$/);
    if (coverMatch && method === 'GET') {
      const item = await engine.getCover(coverMatch[1]);
      return (0, http_response_1.sendBuffer)(res, 200, item.buffer, item.contentType, {
        'Cache-Control': 'private, no-store',
        'Content-Security-Policy': 'sandbox',
      });
    }
    if (pathname === '/api/image' && method === 'GET') {
      const item = await engine.fetchImage(query.url);
      return (0, http_response_1.sendBuffer)(res, 200, item.buffer, item.contentType, {
        'Cache-Control': 'private, no-store',
        'Content-Security-Policy': 'sandbox',
      });
    }
    if (pathname === '/api/search' && method === 'GET') {
      return (0, http_response_1.sendJson)(res, 200, {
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
      return (0, http_response_1.sendJson)(res, 200, { extras: engine.extras.extrasPublic() });
    }
    if (pathname === '/api/extras' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req);
      const extra = await engine.extras.addExtra(body);
      return (0, http_response_1.sendJson)(res, 201, { ok: true, extra });
    }
    if (pathname === '/api/extras/upload' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req, 12 * 1024 * 1024);
      const extra = await engine.extras.addExtraFile(body);
      return (0, http_response_1.sendJson)(res, 201, { ok: true, extra });
    }
    if (pathname === '/api/extras/preview-paths' && method === 'POST') {
      return (0, http_response_1.sendJson)(res, 200, engine.extras.previewPaths(await (0, json_body_1.readJson)(req)));
    }
    if (pathname === '/api/extras/status' && method === 'POST') {
      return (0, http_response_1.sendJson)(res, 200, await engine.extras.extrasStatus());
    }
    if (pathname === '/api/hardlink' && method === 'PUT') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, { ok: true, hardlink: engine.extras.saveHardlink(body) });
    }
    if (pathname === '/api/hardlink/probe' && method === 'GET') {
      return (0, http_response_1.sendJson)(res, 200, { ok: true, probe: engine.extras.probeHardlinkPath(query.path) });
    }
    if (method === 'POST' && (pathname === '/api/media-library/preview' || pathname === '/api/media-library/apply')) {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, await manageMediaLibrary(body, pathname.endsWith('/apply')));
    }
    if (method === 'POST' && pathname === '/api/media-library/resolve') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, resolveMediaPaths(body));
    }
    const mediaTool = pathname.match(/^\/api\/media-library\/(subtitles|rename)\/(preview|apply)$/);
    if (method === 'POST' && mediaTool) {
      const action = mediaTool[1] === 'subtitles' ? 'subtitles' : 'rename';
      const operation = mediaTool[2];
      const body = await (0, json_body_1.readJson)(req, action === 'subtitles' ? 12 * 1024 * 1024 : json_body_1.BODY_LIMIT);
      return (0, http_response_1.sendJson)(res, 200, await manageMediaTool(action, operation === 'apply', body));
    }
    if (method === 'POST' && pathname === '/api/media-library/directories') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, await listMediaDirectories(body));
    }
    const extraHardlinkMatch = pathname.match(/^\/api\/extras\/([^/]+)\/hardlink$/);
    if (extraHardlinkMatch && method === 'POST') {
      return (0, http_response_1.sendJson)(res, 200, await engine.extras.linkExtra(extraHardlinkMatch[1]));
    }
    if (extraHardlinkMatch && method === 'PUT') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, { ok: true, extra: engine.extras.updateExtraHardlink(extraHardlinkMatch[1], body) });
    }
    // 外挂字幕库：批量上传（文件/压缩包 base64）、链接自动抓取、删除
    const extraSubsUploadMatch = pathname.match(/^\/api\/extras\/([^/]+)\/subs\/upload$/);
    if (extraSubsUploadMatch && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req, 64 * 1024 * 1024);
      return (0, http_response_1.sendJson)(res, 200, await engine.extras.addExtraSubsUpload(extraSubsUploadMatch[1], body));
    }
    const extraSubsFetchMatch = pathname.match(/^\/api\/extras\/([^/]+)\/subs\/fetch$/);
    if (extraSubsFetchMatch && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, await engine.extras.addExtraSubsFromUrl(extraSubsFetchMatch[1], body));
    }
    const extraSubsMatch = pathname.match(/^\/api\/extras\/([^/]+)\/subs$/);
    if (extraSubsMatch && method === 'DELETE') {
      return (0, http_response_1.sendJson)(res, 200, engine.extras.removeExtraSubs(extraSubsMatch[1], {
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
      return (0, http_response_1.sendJson)(res, 200, result);
    }
    if (pathname === '/api/bases' && method === 'GET') {
      return (0, http_response_1.sendJson)(res, 200, { bases: engine.data.bases });
    }
    // 站点已内置（蜜柑计划 / 蜜柑计划(境外)），生产模式下禁止增删改；
    // 仅 dev/smoke/demo 显式设置 ANIRSS_DEV_ALLOW_CUSTOM_BASES=1 时临时放开。
    if ((method === 'POST' || method === 'PUT' || method === 'DELETE')
            && (pathname === '/api/bases' || /^\/api\/bases\/[^/]+$/.test(pathname))) {
      requireCustomBases();
    }
    if (pathname === '/api/bases' && method === 'POST') {
      return (0, http_response_1.sendJson)(res, 201, { ok: true, base: createBase(await (0, json_body_1.readJson)(req)) });
    }
    const baseMatch = pathname.match(/^\/api\/bases\/([^/]+)$/);
    if (baseMatch) {
      const id = baseMatch[1];
      const base = findBase(id);
      if (method === 'PUT') {
        return (0, http_response_1.sendJson)(res, 200, updateBase(base, await (0, json_body_1.readJson)(req)));
      }
      if (method === 'DELETE') {
        deleteBase(base);
        return (0, http_response_1.sendJson)(res, 200, { ok: true });
      }
    }
    if (pathname === '/api/paths' && method === 'GET') {
      return (0, http_response_1.sendJson)(res, 200, { paths: engine.data.paths });
    }
    if (pathname === '/api/paths/default-download' && method === 'PUT') {
      return (0, http_response_1.sendJson)(res, 200, setDefaultDownload(await (0, json_body_1.readJson)(req)));
    }
    if (pathname === '/api/paths' && method === 'POST') {
      return (0, http_response_1.sendJson)(res, 201, { ok: true, path: createPath(await (0, json_body_1.readJson)(req)) });
    }
    const pathMatch = pathname.match(/^\/api\/paths\/([^/]+)$/);
    if (pathMatch) {
      const id = pathMatch[1];
      const item = findPath(id);
      if (method === 'PUT') {
        return (0, http_response_1.sendJson)(res, 200, { ok: true, path: updatePath(item, await (0, json_body_1.readJson)(req)) });
      }
      if (method === 'DELETE') {
        deletePath(item);
        return (0, http_response_1.sendJson)(res, 200, { ok: true });
      }
    }
    if (pathname === '/api/subs' && method === 'GET') {
      return (0, http_response_1.sendJson)(res, 200, { subs: readPublicSubs() });
    }
    if (pathname === '/api/subs' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req);
      const result = await engine.createSub(body);
      return (0, http_response_1.sendJson)(res, 201, result);
    }
    const subAction = pathname.match(/^\/api\/subs\/([^/]+)\/(check|preview|reset|toggle|download|download-existing|meta|items|skip-item)$/);
    if (subAction) {
      const id = subAction[1];
      const action = subAction[2];
      const sub = engine.findSub(id);
      if (action === 'meta' && method === 'POST') {
        const result = await engine.refreshSubMeta(id, { throwOnError: true });
        return (0, http_response_1.sendJson)(res, 200, { ok: true, sub: result });
      }
      if (action === 'download-existing' && method === 'POST') {
        const result = await engine.downloadExisting(id);
        return (0, http_response_1.sendJson)(res, 200, result);
      }
      if (action === 'check' && method === 'POST') {
        const body = await (0, json_body_1.readJson)(req);
        const download = body.download === undefined ? true : !!body.download;
        const result = await engine.checkSub(sub, { download, includeExisting: body.includeExisting === true });
        return (0, http_response_1.sendJson)(res, 200, result);
      }
      if (action === 'preview' && method === 'POST') {
        const result = await engine.previewSub(id);
        return (0, http_response_1.sendJson)(res, 200, result);
      }
      if (action === 'reset' && method === 'POST') {
        return (0, http_response_1.sendJson)(res, 200, { ok: true, sub: engine.resetSub(id) });
      }
      if (action === 'toggle' && method === 'POST') {
        const body = await (0, json_body_1.readJson)(req);
        const enabled = body.enabled !== undefined ? !!body.enabled : sub.enabled === false;
        return (0, http_response_1.sendJson)(res, 200, { ok: true, sub: engine.toggleSub(id, enabled) });
      }
      if (action === 'download' && method === 'POST') {
        const body = await (0, json_body_1.readJson)(req);
        const record = await engine.downloadFromSub(id, body.key, { force: !!body.force });
        return (0, http_response_1.sendJson)(res, 200, { ok: record.status !== 'failed', record });
      }
      if (action === 'items' && method === 'GET') {
        return (0, http_response_1.sendJson)(res, 200, engine.getCachedItems(id));
      }
      if (action === 'skip-item' && method === 'PUT') {
        const { key, skipped } = (await (0, json_body_1.readJson)(req)) || {};
        const item = await engine.setSubItemSkipped(sub, key, skipped);
        return (0, http_response_1.sendJson)(res, 200, { item });
      }
    }
    const subMatch = pathname.match(/^\/api\/subs\/([^/]+)$/);
    if (subMatch) {
      const id = subMatch[1];
      engine.findSub(id);
      if (method === 'PUT') {
        const body = await (0, json_body_1.readJson)(req);
        return (0, http_response_1.sendJson)(res, 200, { ok: true, sub: engine.updateSub(id, body) });
      }
      if (method === 'DELETE') {
        engine.deleteSub(id);
        return (0, http_response_1.sendJson)(res, 200, { ok: true });
      }
    }
    if (pathname === '/api/guess-episode' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, { ok: true, ...engine.guessEpisodeTool(body.text) });
    }
    if (pathname === '/api/resolve' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, { ok: true, ...(await engine.resolveName(body)) });
    }
    if (pathname === '/api/preview' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req);
      return (0, http_response_1.sendJson)(res, 200, await engine.previewInput(body));
    }
    if (pathname === '/api/check-all' && method === 'POST') {
      return (0, http_response_1.sendJson)(res, 202, { ok: true, ...engine.checkAll() });
    }
    if (pathname === '/api/downloads' && method === 'GET') {
      const limit = Math.min(1000, Math.max(1, Number(query.limit) || 200));
      return (0, http_response_1.sendJsonGz)(req, res, 200, { downloads: engine.downloadsPublic(limit) });
    }
    if (pathname === '/api/downloads' && method === 'DELETE') {
      return (0, http_response_1.sendJson)(res, 200, { ok: true, ...engine.clearDownloads() });
    }
    const retryMatch = pathname.match(/^\/api\/downloads\/([^/]+)\/retry$/);
    if (retryMatch && method === 'POST') {
      const record = await engine.retryDownload(retryMatch[1]);
      return (0, http_response_1.sendJson)(res, 200, { ok: record.status === 'ok', record });
    }
    const allowMatch = pathname.match(/^\/api\/downloads\/([^/]+)\/allow-redownload$/);
    if (allowMatch && method === 'POST') {
      return (0, http_response_1.sendJson)(res, 200, engine.allowRedownload(allowMatch[1]));
    }
    if (pathname === '/api/logs' && method === 'GET') {
      return (0, http_response_1.sendJson)(res, 200, { logs: engine.data.logs.slice(0, 200) });
    }
    if (pathname === '/api/export' && method === 'GET') {
      const data = Buffer.from(JSON.stringify(engine.exportConfig(), null, 2), 'utf8');
      const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      return (0, http_response_1.sendBuffer)(res, 200, data, 'application/json; charset=utf-8', {
        'Content-Disposition': `attachment; filename="anirss-backup-${stamp}.json"`,
      });
    }
    if (pathname === '/api/import' && method === 'POST') {
      const body = await (0, json_body_1.readJson)(req, 12 * 1024 * 1024);
      return (0, http_response_1.sendJson)(res, 200, engine.importConfig(body));
    }
    throw httpError(404, `接口不存在：${method} ${pathname}`, 'API_NOT_FOUND');
  };
}
