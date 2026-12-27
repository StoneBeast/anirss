import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { IncomingMessage } from 'node:http';

export interface Source {
  isSocketGateway: boolean;
  gatewayPrefix: string;
}

export type Session = { type: string; csrfToken: string };

export interface Access<C> {
  resolveContext(req: IncomingMessage, source: Source): C;
  auth: {
    isCorrupt(): boolean;
    corruptMessage(): string;
    isInitialized(): boolean;
    authenticateRequest(req: IncomingMessage, ctx: C, options: { isPoll: boolean }): {
      ok: boolean;
      session?: Session | null;
      idHash?: string;
    };
    verifyWriteRequest(req: IncomingMessage, ctx: C, options: { session: unknown } | { requirePreCsrf: true }): void;
  };
}

export function createAuthorization<C>(context: Access<C>, sourceFor: (req: IncomingMessage) => Source,
  capture?: (req: IncomingMessage, ctx: C, session: Session, idHash: string) => void,
) {
  return async function authorize({ raw }: FastifyRequest, reply: FastifyReply) {
    const { auth } = context;
    const ctx = context.resolveContext(raw, sourceFor(raw));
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
    if (raw.method && ['POST', 'PUT', 'DELETE', 'PATCH'].includes(raw.method)) {
      auth.verifyWriteRequest(raw, ctx, { session: result.session });
    }
    if (capture) {
      if (!result.idHash) return reply.code(401).send({ error: '请先登录', code: 'AUTH_REQUIRED' });
      capture(raw, ctx, result.session, result.idHash);
    }
  };
}

// 只在受保护的插件作用域安装门禁，避免匿名路由和宿主重复认证。
export function protectedRoutes(
  authorize: ReturnType<typeof createAuthorization>,
  register: (routes: FastifyInstance) => void,
) {
  return async (routes: FastifyInstance) => {
    routes.addHook('onRequest', authorize);
    register(routes);
  };
}
