#!/usr/bin/env node
import fs = require('node:fs');
import { once } from 'node:events';
import path = require('node:path');
import type { Server } from 'node:http';
import type { Readable } from 'node:stream';
import { createHttpServer, type NextDispatcher } from './http-dispatch';

import { Store } from './store';
import engineModule = require('./engine');
const { Engine } = engineModule;
import { createStateCache } from './state-cache';
import { readJson } from './json-body';
import { AuthManager } from './auth';
import updatesModule = require('./updates');
const { createUpdateChecker } = updatesModule;
import controlModule = require('./control');
const { prepareSocket, startResetServer } = controlModule;
import { runOfflineResetAuth } from './offline-reset';
import { destroyAll as destroyAgents } from './agents';
import { createApiOperations } from './api-operations';
import utilModule = require('./util');
const { APP_NAME, APP_VERSION } = utilModule;

const SERVER_DIR = __dirname;
const APP_DIR = path.resolve(SERVER_DIR, '..');
// 环境变量统一用 ANIRSS_*；同时兼容旧的 QBRSS_*（1.7.0 之前的部署脚本）
const env = (name: string) => process.env[`ANIRSS_${name}`] || process.env[`QBRSS_${name}`] || '';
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
function migrateLegacyData(dir: string) {
  if (fs.existsSync(path.join(dir, 'config.json')) || fs.existsSync(path.join(dir, 'sessions.json'))) return;
  const candidates = [
    process.env.QBRSS_DATA || '',
    '/var/apps/qbrss/var',
    process.env.ANIRSS_LEGACY_SIBLING_DATA || path.join(APP_DIR, '..', '..', 'qbrss', 'data'),
  ].filter(Boolean);
  for (const from of candidates) {
    try {
      if (!fs.existsSync(path.join(from, 'config.json'))) continue;
      fs.mkdirSync(dir, { recursive: true });
      fs.cpSync(from, dir, { recursive: true, force: false, errorOnExist: false });
      console.log(`[anirss] 已从旧数据目录迁移：${from} -> ${dir}`);
      return;
    } catch (e) {
      console.error(`[anirss] 迁移旧数据失败（${from}）：${(e as Error).message}`);
    }
  }
}

async function start() {
  migrateLegacyData(DATA_DIR);
  const store = new Store(path.join(DATA_DIR, 'config.json'));
  const engine = new Engine(store);
  const readState = createStateCache(engine);
  const operations = createApiOperations(store, engine, IS_FNOS);
  const auth = new AuthManager(store, { logger: (level, msg) => engine.log(level, msg) });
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

  // 正式与 Next 组装运行目录均配送 Fastify。缺包或初始化失败时在监听前退出。
  let handlers: Parameters<typeof createHttpServer>[0];
  if (utilModule.BUNDLED_API) {
    const context = {
      app: APP_NAME,
      version: APP_VERSION,
      port: PORT,
      socket: !!SOCKET,
      auth,
      resolveContext: auth.resolveContext.bind(auth),
      readState,
      ...operations,
      getCover: engine.getCover.bind(engine),
      fetchImage: engine.fetchImage.bind(engine),
      readMediaSubtitleJson: (stream: Readable) => readJson(stream, 12 * 1024 * 1024),
      exportConfig: () => engine.exportConfig(),
      importConfig: engine.importConfig.bind(engine),
      readImportJson: (stream: Readable) => readJson(stream, 12 * 1024 * 1024),
      readExtras: () => engine.extras.extrasPublic(),
      probeHardlinkPath: engine.extras.probeHardlinkPath.bind(engine.extras),
      saveHardlink: engine.extras.saveHardlink.bind(engine.extras),
      updateExtraHardlink: engine.extras.updateExtraHardlink.bind(engine.extras),
      linkExtra: engine.extras.linkExtra.bind(engine.extras),
      readTorrentJson: (stream: Readable) => readJson(stream, 12 * 1024 * 1024),
      readSubtitleJson: (stream: Readable) => readJson(stream, 64 * 1024 * 1024),
      uploadSubtitles: engine.extras.addExtraSubsUpload.bind(engine.extras),
      fetchSubtitles: engine.extras.addExtraSubsFromUrl.bind(engine.extras),
      removeSubtitles: engine.extras.removeExtraSubs.bind(engine.extras),
      addMagnet: engine.extras.addExtra.bind(engine.extras),
      addTorrentFile: engine.extras.addExtraFile.bind(engine.extras),
      deleteExtra: engine.extras.deleteExtra.bind(engine.extras),
      refreshExtras: () => engine.extras.extrasStatus(),
      previewExtraPaths: engine.extras.previewPaths.bind(engine.extras),
      checkAll: () => engine.checkAll(),
      getCachedItems: engine.getCachedItems.bind(engine),
      createSub: engine.createSub.bind(engine),
      findSub: engine.findSub.bind(engine),
      setSubItemSkipped: engine.setSubItemSkipped.bind(engine),
      checkSub: engine.checkSub.bind(engine),
      previewSub: engine.previewSub.bind(engine),
      logSubPreviewFailure: (message: string) => engine.log('error', `POST /api/subs/:id/preview -> ${message}`),
      downloadFromSub: engine.downloadFromSub.bind(engine),
      downloadExisting: engine.downloadExisting.bind(engine),
      refreshSubMeta: engine.refreshSubMeta.bind(engine),
      resetSub: engine.resetSub.bind(engine),
      toggleSub: engine.toggleSub.bind(engine),
      updateSub: engine.updateSub.bind(engine),
      deleteSub: engine.deleteSub.bind(engine),
      readLogs: () => engine.data.logs,
      readBases: () => engine.data.bases,
      readPaths: () => engine.data.paths,
      resolveName: engine.resolveName.bind(engine),
      guessEpisode: engine.guessEpisodeTool.bind(engine),
      previewInput: engine.previewInput.bind(engine),
      logPreviewFailure: (message: string) => engine.log('error', `POST /api/preview -> ${message}`),
      searchBangumi: engine.searchBangumi.bind(engine),
      logSearchFailure: (message: string) => engine.log('error', `GET /api/search -> ${message}`),
      allowRedownload: engine.allowRedownload.bind(engine),
      retryDownload: engine.retryDownload.bind(engine),
      clearDownloads: () => engine.clearDownloads(),
      readDownloads: engine.downloadsPublic.bind(engine),
      qbStatus: engine.qbStatus.bind(engine),
      readJson,
      testProxy: engine.testProxy.bind(engine),
      saveProxy: engine.saveProxy.bind(engine),
      saveQb: engine.saveQb.bind(engine),
      testQb: engine.testQb.bind(engine),
      logQbFailure: (message: string) => engine.log('error', `POST /api/qb/test -> ${message}`),
      checkForUpdates,
      logUpdateFailure: (message: string) => engine.log('error', `POST /api/updates/check -> ${message}`),
    };
    const api: { createDispatcher(input: typeof context): Promise<NextDispatcher> } = require('./api.bundle.js');
    handlers = { gatewayPrefix: GATEWAY_PREFIX, nextApi: await api.createDispatcher(context) };
  } else {
    const { createNativeApi }: typeof import('./native-api') = require('./native-api');
    const handleApi = createNativeApi({ engine, auth, operations, readState, checkForUpdates, socket: !!SOCKET, port: PORT });
    handlers = { gatewayPrefix: GATEWAY_PREFIX, auth, engine, handleApi };
  }

  const servers: Server[] = [];
  if (process.env.ANIRSS_PASSWORD_SOCKET) {
    try {
      const adminServer = await startResetServer(
        process.env.ANIRSS_PASSWORD_SOCKET,
        (password) => auth.resetPassword(password, { source: '容器终端' }),
      );
      adminServer.on('error', (err) => console.error(`[anirss] 容器终端重置监听异常：${err.message}`));
      servers.push(adminServer);
    } catch (err) {
      console.error(`[anirss] 无法启用容器终端重置：${(err as Error).message}`);
    }
  }
  let closing = false;
  const shutdown = async (signal: string, exitCode = 0) => {
    if (closing) return;
    closing = true;
    console.log(`[anirss] ${signal} received, shutting down`);
    // 在部署脚本的停止期限内给在途请求留出时间，避免慢连接无限阻塞退出。
    const deadline = setTimeout(() => {
      console.error('[anirss] 关闭服务超时');
      process.exit(1);
    }, 5000);
    engine.stop();
    await Promise.all(servers.map((server) => new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeIdleConnections?.();
    })));
    if ('nextApi' in handlers) await handlers.nextApi.close();
    destroyAgents();
    clearTimeout(deadline);
    // exit 钩子统一落盘，包括关闭期间完成的会话变更。
    process.exit(exitCode);
  };
  const requestShutdown = (signal: string) => {
    shutdown(signal).catch((err: Error) => {
      console.error(`[anirss] 关闭服务失败：${err.message}`);
      process.exit(1);
    });
  };
  process.on('SIGTERM', () => requestShutdown('SIGTERM'));
  process.on('SIGINT', () => requestShutdown('SIGINT'));
  // 兜底：非常规退出路径（未捕获异常等）也别丢掉排队的配置写入
  process.on('exit', () => {
    store.flush();
    auth.flushSessions();
  });

  const listen = async (target: { path: string } | { port: number; host: string }) => {
    const server = createHttpServer(handlers, 'path' in target);
    server.listen(target);
    await once(server, 'listening');
    servers.push(server);
    server.on('error', (err) => console.error(`[anirss] HTTP 监听异常：${err.message}`));
  };

  try {
    if (SOCKET && process.platform !== 'win32') await prepareSocket(SOCKET, '网关套接字');
    if (PORT) {
      await listen({ port: PORT, host: HOST });
      console.log(`[anirss] listening on http://${HOST}:${PORT}`);
      if (HOST === '0.0.0.0') {
        console.log(`[anirss] 浏览器访问：http://<NAS-IP>:${PORT}`);
      } else {
        console.log(`[anirss] 本机访问：http://127.0.0.1:${PORT}`);
      }
    }
    if (SOCKET) {
      await listen({ path: SOCKET });
      if (process.platform !== 'win32') fs.chmodSync(SOCKET, 0o660);
      console.log(`[anirss] listening on ${SOCKET}`);
      console.log(`[anirss] gateway prefix ${GATEWAY_PREFIX}`);
    }
  } catch (err) {
    console.error(`[anirss] 监听失败：${(err as Error).message}`);
    await shutdown('startup failure', 1);
    return;
  }

  console.log(`[anirss] version ${APP_VERSION}`);
  console.log(`[anirss] data dir ${DATA_DIR}`);
  if (!auth.isCorrupt() && !auth.isInitialized()) {
    console.log('[anirss] 尚未设置管理员密码，请首次打开页面完成初始化（或使用 ANIRSS_AUTH_PASS 预置）。');
  }
  engine.start();
  engine.log('info', `HTTP 服务已启动（${SOCKET ? `socket ${SOCKET}` : `port ${PORT}`}）`);
}

// A direct node app/server/index.js (and node .) in a checkout must use
// the same assembled runtime as npm start, never silently serve old pages.
// Only the explicit legacy regression launcher still runs the source dispatcher.
if (!utilModule.BUNDLED_API && process.env.ANIRSS_LEGACY_DEV !== '1') {
  require(path.join(APP_DIR, '..', 'dev/start-source.js'));
} else {
  start().catch((e) => {
    console.error(`[anirss] 启动失败：${e && e.message ? e.message : e}`);
    process.exit(1);
  });
}
