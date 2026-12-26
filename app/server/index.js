#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { createHttpServer } = require('./http-dispatch');
const { createNativeApi } = require('./native-api');

const { Store } = require('./store');
const { Engine } = require('./engine');
const { createStateCache } = require('./state-cache');
const { readJson } = require('./json-body');
const { AuthManager } = require('./auth');
const { createUpdateChecker } = require('./updates');
const { startResetServer } = require('./control');
const { runOfflineResetAuth } = require('./offline-reset');
const { destroyAll: destroyAgents } = require('./agents');
const { createApiOperations } = require('./api-operations');
const { APP_NAME, APP_VERSION } = require('./util');

const SERVER_DIR = __dirname;
const APP_DIR = path.resolve(SERVER_DIR, '..');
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

let readState;
let operations;

async function start() {
  migrateLegacyData(DATA_DIR);
  store = new Store(path.join(DATA_DIR, 'config.json'));
  engine = new Engine(store);
  readState = createStateCache(engine);
  operations = createApiOperations(store, engine, IS_FNOS);
  auth = new AuthManager(store, { logger: (level, msg) => engine.log(level, msg) });
  if (store.secretInfo && store.secretInfo.migratedFields.length) {
    const fieldText = store.secretInfo.migratedFields.join('、');
    console.log(`[anirss] 已将旧版明文凭据原子迁移为静态加密存储（${fieldText}）`);
    engine.log('info', `已将旧版明文凭据迁移为静态加密存储（${fieldText}）`);
  }

  if (process.argv.includes('--reset-auth')) {
    await runOfflineResetAuth(process.argv.slice(2), auth);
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
      ...operations,
      getCover: (id) => engine.getCover(id),
      fetchImage: (url) => engine.fetchImage(url),
      readMediaSubtitleJson: (stream) => readJson(stream, 12 * 1024 * 1024),
      exportConfig: () => engine.exportConfig(),
      importConfig: (body) => engine.importConfig(body),
      readImportJson: (stream) => readJson(stream, 12 * 1024 * 1024),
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

  const handleApi = createNativeApi({ engine, auth, operations, readState, checkForUpdates, socket: !!SOCKET, port: PORT });
  const handlers = { gatewayPrefix: GATEWAY_PREFIX, auth, engine, nextApi, handleApi };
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
    const tcpServer = createHttpServer(handlers, false);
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
    const socketServer = createHttpServer(handlers, true);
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
