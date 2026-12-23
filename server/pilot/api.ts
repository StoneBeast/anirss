import fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import type { IncomingMessage } from 'node:http';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';

interface Context<C> {
  app: string;
  version: string;
  socket: boolean;
  port: number | null;
  resolveContext(req: IncomingMessage): C;
  auth: {
    isCorrupt(): boolean;
    corruptMessage(): string;
    isInitialized(): boolean;
    authenticateRequest(req: IncomingMessage, ctx: C, options: { isPoll: boolean }): {
      ok: boolean;
      session?: unknown;
    };
  };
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
export function createApp<C>(context: Context<C>) {
  const api = fastify({ exposeHeadRoutes: false }).withTypeProvider<TypeBoxTypeProvider>();
  api.addHook('onRequest', async (_request, reply) => {
    reply.headers({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': 'no-store',
    });
  });
  async function authorize({ raw }: FastifyRequest, reply: FastifyReply) {
    const { auth } = context;
    const ctx = context.resolveContext(raw);
    if (auth.isCorrupt()) {
      return reply.code(503).send({ error: auth.corruptMessage(), code: 'AUTH_CORRUPT' });
    }
    if (!auth.isInitialized()) {
      return reply.code(401).send({ error: '请先设置管理员密码', code: 'AUTH_SETUP_REQUIRED' });
    }
    const result = auth.authenticateRequest(raw, ctx, { isPoll: raw.headers['x-anirss-poll'] === '1' });
    if (!result.ok || !result.session) {
      return reply.code(401).send({ error: '请先登录', code: 'AUTH_REQUIRED' });
    }
  }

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

  api.register(async (protectedRoutes) => {
    protectedRoutes.addHook('onRequest', authorize);
    protectedRoutes.get('/api/logs', async () => ({ logs: context.readLogs().slice(0, 200) }));
  });
  return api;
}
