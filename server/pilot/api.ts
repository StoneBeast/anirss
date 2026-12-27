import { registerPublicAuth, registerSessionAuth, type Account } from './account';
import fastify from 'fastify';
import { createAuthorization, protectedRoutes, type Access, type Source } from './access';
import { sendError } from './errors';
import { publicSub, registerSubs, type SubQueries } from './subs';
import { registerMedia, type MediaQueries } from './media';
import { registerBackup, type BackupQueries } from './backup';
import { hardlinkConfig, publicExtra, registerExtras, type ExtraQueries } from './extras';
import { preset, registerPaths, type PathQueries } from './paths';
import { site, registerBases, type BaseQueries } from './bases';
import { registerPreview, type PreviewQueries } from './preview';
import { registerSearch, type SearchQueries } from './search';
import { registerImages, type ImageQueries } from './images';
import { downloadHistory, registerDownloads, type DownloadQueries } from './downloads';
import { publicProxy, registerProxy, type ProxyQueries } from './proxy';
import { publicQb, registerQb, type QbQueries } from './qb';
import { registerUpdates, type UpdateQueries } from './updates';
import { parse } from 'node:querystring';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

// 第二次打包注入与当前响应 schema 一一对应的独立序列化器。
declare const compiledResponses: ReadonlyMap<string, () => (value: unknown) => string>;

interface Context<C> extends Access<C>, BackupQueries, BaseQueries, DownloadQueries, ExtraQueries, ImageQueries, MediaQueries, PathQueries, PreviewQueries, ProxyQueries, QbQueries, SearchQueries, SubQueries, UpdateQueries {
  auth: Access<C>['auth'] & Account<C>;
  app: string;
  version: string;
  socket: boolean;
  port: number | null;
  readState(ifNoneMatch: string | undefined, gzip: boolean): { etag: string; body: Buffer | null };
  readLogs(): readonly unknown[];
}

const health = Type.Object({
  ok: Type.Literal(true),
  app: Type.String(),
  version: Type.String(),
  socket: Type.Boolean(),
  port: Type.Union([Type.Integer(), Type.Null()]),
  uptime: Type.Integer(),
});

interface Host {
  requests: WeakMap<IncomingMessage, { source: Source; originalUrl: string; pathname: string }>;
  routes: Set<string>;
  idRoutes: Set<string>;
}

// 历史配置中的日志不会被 Store 重写，非标准条目仍按原值返回。
const logs = Type.Array(Type.Union([
  Type.Object({ at: Type.Number(), level: Type.String(), msg: Type.String() }, { additionalProperties: true }),
  Type.Unknown(),
]));
const logPage = Type.Object({ logs });
const state = Type.Object({
  app: Type.Object({
    name: Type.String(), version: Type.String(), startedAt: Type.Number(), serverTime: Type.Number(),
    dataDir: Type.String(), revision: Type.Number(),
  }),
  qb: publicQb, proxy: publicProxy, hardlink: hardlinkConfig, bases: Type.Array(site), paths: Type.Array(preset),
  subs: Type.Array(publicSub), extras: Type.Array(publicExtra), downloads: downloadHistory, logs,
  checkingIds: Type.Array(Type.String()),
  stats: Type.Object({
    subs: Type.Integer(), enabled: Type.Integer(), due: Type.Integer(), downloadsToday: Type.Integer(),
    downloadsTotal: Type.Integer(), failed: Type.Integer(), pending: Type.Integer(), checking: Type.Integer(),
    queued: Type.Integer(), bases: Type.Integer(), paths: Type.Integer(),
  }),
});

export function createApp<C>(context: Context<C>, host?: Host) {
  const api = fastify({
    exposeHeadRoutes: false,
    schemaController: typeof compiledResponses === 'undefined' ? undefined : {
      compilersFactory: {
        buildSerializer: () => ({ schema, method, url, httpStatus }) => {
          const create = compiledResponses.get(JSON.stringify(schema));
          if (!create) throw new Error(`Missing response serializer: ${method} ${url} ${httpStatus}`);
          return create();
        },
      },
    },
    // 与宿主 url.parse(url, true) 保持相同的重复参数和数量上限。
    routerOptions: { querystringParser: parse, maxParamLength: 16384 },
  }).withTypeProvider<TypeBoxTypeProvider>();
  // 只接管已注册的方法与精确路径，其余 API 走统一鉴权。
  api.addHook('onRoute', ({ method, url }) => {
    if (!host) return;
    const registry = url.split('/').includes(':id') ? host.idRoutes : host.routes;
    registry.add(`${method} ${url}`);
  });
  api.addHook('onRequest', async ({ raw }, reply) => {
    const incoming = host?.requests.get(raw);
    if (incoming) raw.url = incoming.originalUrl;
    reply.headers({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
  });
  api.setErrorHandler(sendError);
  const sourceFor = (req: IncomingMessage) =>
    host?.requests.get(req)?.source ?? { isSocketGateway: false, gatewayPrefix: '' };
  const authorize = createAuthorization(context, sourceFor);
  // 未匹配的方法也先鉴权。原生入口不会读取这些请求的正文。
  api.addHook('onRequest', async (request, reply) => {
    if (!request.is404) return;
    const path = host?.requests.get(request.raw)?.pathname ?? request.url.split('?')[0];
    await authorize(request, reply);
    if (reply.sent) return;
    const method = request.method;
    // 原生入口在方法判断前执行站点限制和资源查找。
    const base = /^\/api\/bases\/([^/]+)$/.exec(path);
    if ((base || path === '/api/bases') && ['POST', 'PUT', 'DELETE'].includes(method)) {
      context.requireCustomBases();
    }
    if (base) context.findBase(base[1]);
    const preset = /^\/api\/paths\/([^/]+)$/.exec(path);
    if (preset) context.findPath(preset[1]);
    const sub = /^\/api\/subs\/([^/]+)(?:\/(?:check|preview|reset|toggle|download|download-existing|meta|items|skip-item))?$/.exec(path);
    if (sub) context.findSub(sub[1]);
    return reply.code(404).send({ error: `接口不存在：${method} ${path}`, code: 'API_NOT_FOUND' });
  });
  registerPublicAuth(api, context, sourceFor);
  registerSessionAuth(api, context, sourceFor);

  api.get('/api/health', { schema: { response: { 200: health } } }, async () => ({
    ok: true as const,
    app: context.app,
    version: context.version,
    socket: context.socket,
    port: context.port || null,
    uptime: Math.round(process.uptime()),
  }));

  api.register(protectedRoutes(authorize, (routes) => {
    // 缓存已经编码 JSON 和 gzip，直接发送原始字节，304 没有实体。
    routes.get('/api/state', {
      schema: { response: { 200: state, 304: Type.Null() } },
    }, async ({ headers }, reply) => {
      const gzip = /\bgzip\b/i.test(headers['accept-encoding'] || '');
      const { etag, body } = context.readState(headers['if-none-match'], gzip);
      reply.header('ETag', etag).header('Vary', 'Accept-Encoding');
      if (body === null) {
        // 与原生入口一致，304 只返回缓存校验头，不附带实体。
        reply.removeHeader('Cache-Control').removeHeader('Referrer-Policy').removeHeader('X-Content-Type-Options');
        return reply.code(304).send();
      }
      if (gzip) reply.header('Content-Encoding', 'gzip');
      return reply.type('application/json; charset=utf-8').send(body);
    });
    registerSubs(routes, context);
    registerBackup(routes, context);
    registerExtras(routes, context);
    registerMedia(routes, context);
    routes.get('/api/logs', { schema: { response: { 200: logPage } } }, async () => ({ logs: context.readLogs().slice(0, 200) }));
    registerBases(routes, context);
    registerPaths(routes, context);
    registerPreview(routes, context);
    registerSearch(routes, context);
    registerImages(routes, context);
    registerDownloads(routes, context);
    registerProxy(routes, context);
    registerQb(routes, context);
    registerUpdates(routes, context);
  }));
  return api;
}

// 只接收宿主已解码并剥离网关前缀的路径。非 API 请求由宿主继续处理。
export async function createDispatcher<C>(context: Context<C>) {
  const host: Host = { requests: new WeakMap(), routes: new Set(), idRoutes: new Set() };
  const api = createApp(context, host);
  await api.ready();
  return {
    dispatch(req: IncomingMessage, res: ServerResponse, pathname: string, source: Source) {
      if (!pathname.startsWith('/api/')) return false;
      let routePath = pathname;
      if (!host.routes.has(`${req.method} ${pathname}`)) {
        // 动态路径统一为 /api/资源/:id[/操作]，只匹配注册过的方法和完整后缀。
        const match = /^(\/api\/[^/]+\/)([^/]+)(.*)$/s.exec(pathname);
        if (match && host.idRoutes.has(`${req.method} ${match[1]}:id${match[3]}`)) {
          // 宿主已解码一次。只重新编码 ID，保留其中的 %、? 和 #。
          routePath = match[1] + encodeURIComponent(match[2]) + match[3];
        } else {
          // 避免路由器再次解释已解码的问号、百分号或网关前缀。
          routePath = '/';
        }
      }
      const originalUrl = req.url ?? '/';
      host.requests.set(req, { source, originalUrl, pathname });
      const query = originalUrl.indexOf('?');
      req.url = routePath + (query < 0 ? '' : originalUrl.slice(query));
      api.routing(req, res);
      return true;
    },
    close: () => api.close(),
  };
}
