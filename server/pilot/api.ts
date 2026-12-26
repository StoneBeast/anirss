import { registerPublicAuth, registerSessionAuth, type Account } from './account';
import fastify from 'fastify';
import { createAuthorization, protectedRoutes, type Access, type Source } from './access';
import { sendError } from './errors';
import { registerSubs, type SubQueries } from './subs';
import { registerMedia, type MediaQueries } from './media';
import { registerBackup, type BackupQueries } from './backup';
import { registerExtras, type ExtraQueries } from './extras';
import { registerPaths, type PathQueries } from './paths';
import { registerBases, type BaseQueries } from './bases';
import { registerPreview, type PreviewQueries } from './preview';
import { registerSearch, type SearchQueries } from './search';
import { registerImages, type ImageQueries } from './images';
import { registerDownloads, type DownloadQueries } from './downloads';
import { registerProxy, type ProxyQueries } from './proxy';
import { registerQb, type QbQueries } from './qb';
import { registerUpdates, type UpdateQueries } from './updates';
import { parse } from 'node:querystring';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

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
  requests: WeakMap<IncomingMessage, { source: Source; originalUrl: string }>;
  routes: Set<string>;
}

export function createApp<C>(context: Context<C>, host?: Host) {
  const api = fastify({
    exposeHeadRoutes: false,
    // 与宿主 url.parse(url, true) 保持相同的重复参数和数量上限。
    routerOptions: { querystringParser: parse, maxParamLength: 16384 },
  }).withTypeProvider<TypeBoxTypeProvider>();
  // 只接管已注册的方法与精确路径，同路径的其他方法仍由原生入口处理。
  api.addHook('onRoute', ({ method, url }) => {
    if (method === 'GET' || method === 'POST' || method === 'PUT' || method === 'DELETE') host?.routes.add(`${method} ${url}`);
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
  registerPublicAuth(api, context, sourceFor);
  registerSessionAuth(api, context, sourceFor);

  api.setNotFoundHandler({ preHandler: authorize }, (request, reply) => {
    const path = request.url.split('?')[0];
    return reply.code(404).send({ error: `接口不存在：${request.method} ${path}`, code: 'API_NOT_FOUND' });
  });
  api.get('/api/health', { schema: { response: { 200: health } } }, async () => ({
    ok: true as const,
    app: context.app,
    version: context.version,
    socket: context.socket,
    port: context.port || null,
    uptime: Math.round(process.uptime()),
  }));

  api.register(protectedRoutes(authorize, (routes) => {
    routes.get('/api/state', async ({ headers }, reply) => {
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
    routes.get('/api/logs', async () => ({ logs: context.readLogs().slice(0, 200) }));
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

// 只接收宿主已解码并剥离网关前缀的路径。未接管的请求由宿主继续处理。
export async function createDispatcher<C>(context: Context<C>) {
  const host: Host = { requests: new WeakMap(), routes: new Set() };
  const api = createApp(context, host);
  await api.ready();
  return {
    dispatch(req: IncomingMessage, res: ServerResponse, pathname: string, source: Source) {
      let routePath = pathname;
      if (
        (req.method === 'DELETE' && /^\/api\/extras\/[^/]+$/.test(pathname)) ||
        ((req.method === 'PUT' || req.method === 'DELETE') && /^\/api\/(?:bases|paths|subs)\/[^/]+$/.test(pathname)) ||
        (req.method === 'GET' && /^\/api\/cover\/[^/]+$/.test(pathname))
      ) {
        // 宿主已解码一次。重新编码单个参数，避免路由器把 ID 中的 %、?、# 当作 URL 语法。
        const start = pathname.lastIndexOf('/') + 1;
        routePath = pathname.slice(0, start) + encodeURIComponent(pathname.slice(start));
      } else if (req.method === 'POST' && /^\/api\/extras\/[^/]+\/subs\/(upload|fetch)$/.test(pathname)) {
        const start = '/api/extras/'.length;
        const end = pathname.indexOf('/', start);
        routePath = pathname.slice(0, start) + encodeURIComponent(pathname.slice(start, end)) + pathname.slice(end);
      } else if (
        (req.method === 'DELETE' && /^\/api\/extras\/[^/]+\/subs$/.test(pathname)) ||
        ((req.method === 'POST' || req.method === 'PUT') && /^\/api\/extras\/[^/]+\/hardlink$/.test(pathname)) ||
        (req.method === 'POST' && /^\/api\/downloads\/[^/]+\/(retry|allow-redownload)$/.test(pathname)) ||
        (req.method === 'POST' && /^\/api\/subs\/[^/]+\/(toggle|reset|preview|check|download|download-existing|meta)$/.test(pathname)) ||
        (req.method === 'PUT' && /^\/api\/subs\/[^/]+\/skip-item$/.test(pathname)) ||
        (req.method === 'GET' && /^\/api\/subs\/[^/]+\/items$/.test(pathname))
      ) {
        const end = pathname.lastIndexOf('/');
        const start = pathname.lastIndexOf('/', end - 1) + 1;
        routePath = pathname.slice(0, start) + encodeURIComponent(pathname.slice(start, end)) + pathname.slice(end);
      } else if (!host.routes.has(`${req.method} ${pathname}`)) return false;
      const originalUrl = req.url ?? '/';
      host.requests.set(req, { source, originalUrl });
      const query = originalUrl.indexOf('?');
      req.url = routePath + (query < 0 ? '' : originalUrl.slice(query));
      api.routing(req, res);
      return true;
    },
    close: () => api.close(),
  };
}
