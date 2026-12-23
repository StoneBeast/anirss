import fastify from 'fastify';
import { createAuthorization, protectedRoutes, type Access, type Source } from './access';
import { sendError } from './errors';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

interface Context<C> extends Access<C> {
  app: string;
  version: string;
  socket: boolean;
  port: number | null;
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

// 独立打包试点。身份、会话与日志由宿主提供，不创建第二套业务实例。
type Requests = WeakMap<IncomingMessage, { source: Source; originalUrl: string }>;

export function createApp<C>(context: Context<C>, requests?: Requests) {
  const api = fastify({ exposeHeadRoutes: false }).withTypeProvider<TypeBoxTypeProvider>();
  api.addHook('onRequest', async ({ raw }, reply) => {
    const incoming = requests?.get(raw);
    if (incoming) raw.url = incoming.originalUrl;
    reply.headers({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
  });
  api.setErrorHandler(sendError);
  const authorize = createAuthorization(context, (req) =>
    requests?.get(req)?.source ?? { isSocketGateway: false, gatewayPrefix: '' });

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
    routes.get('/api/logs', async () => ({ logs: context.readLogs().slice(0, 200) }));
  }));
  return api;
}

// 只接收宿主已解码并剥离网关前缀的路径。未接管的请求由宿主继续处理。
export async function createDispatcher<C>(context: Context<C>) {
  const requests: Requests = new WeakMap();
  const api = createApp(context, requests);
  await api.ready();
  return {
    dispatch(req: IncomingMessage, res: ServerResponse, pathname: string, source: Source) {
      if (req.method !== 'GET' || (pathname !== '/api/health' && pathname !== '/api/logs')) return false;
      const originalUrl = req.url ?? '/';
      requests.set(req, { source, originalUrl });
      const query = originalUrl.indexOf('?');
      req.url = pathname + (query < 0 ? '' : originalUrl.slice(query));
      api.routing(req, res);
      return true;
    },
    close: () => api.close(),
  };
}
