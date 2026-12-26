import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';
import type { Access, Source } from './access';

type Body = Record<string, unknown>;
type Session = { type: string; csrfToken: string };
type Login = { username: string; rawToken: string; record: Session };

export interface Account<C> {
  statusPayload(req: IncomingMessage, ctx: C): { body: object; setCookies: string[] };
  setup(body: Body, ctx: C): Promise<Login>;
  login(body: Body, ctx: C): Promise<Login>;
  recoverPassword(body: Body, ctx: C): Promise<unknown>;
  bypassLogin(ctx: C): Login;
  sessionCookieHeader(token: string, record: Session, ctx: C): string;
  clearSessionCookieHeader(ctx: C): string;
  bypassPausedCookieHeader(paused: boolean, ctx: C): string;
  publicSecurity(ctx: C, session?: Session): object;
}

type Host<C> = Access<C> & { readJson(stream: Readable, limit?: number): Promise<Body> };

function sendLogin<C>(reply: FastifyReply, auth: Account<C>, ctx: C, login: Login, security?: object) {
  const { rawToken, record, username } = login;
  reply.header('Set-Cookie', [
    auth.sessionCookieHeader(rawToken, record, ctx),
    auth.bypassPausedCookieHeader(false, ctx),
  ]);
  return { ok: true, username, sessionType: record.type, csrfToken: record.csrfToken, security };
}

export function registerPublicAuth<C>(
  api: FastifyInstance, host: Host<C>, sourceFor: (req: IncomingMessage) => Source,
) {
  const { auth } = host;
  api.get('/api/auth/status', async ({ raw }, reply) => {
    const status = auth.statusPayload(raw, host.resolveContext(raw, sourceFor(raw)));
    if (status.setCookies.length) reply.header('Set-Cookie', status.setCookies);
    return status.body;
  });

  api.register(async (routes) => {
    const contexts = new WeakMap<IncomingMessage, C>();
    routes.addHook('onRequest', async ({ raw }) => {
      const ctx = host.resolveContext(raw, sourceFor(raw));
      auth.verifyWriteRequest(raw, ctx, { requirePreCsrf: true });
      contexts.set(raw, ctx);
    });
    routes.removeAllContentTypeParsers();
    routes.addContentTypeParser('*', async (req: FastifyRequest, stream: Readable) => {
      if (req.routeOptions.url === '/api/auth/bypass') return {};
      return host.readJson(stream, 4096);
    });
    routes.post<{ Body: Body }>('/api/auth/setup', async ({ raw, body }, reply) => {
      const ctx = contexts.get(raw)!;
      const created = await auth.setup(body ?? {}, ctx);
      return sendLogin(reply.code(201), auth, ctx, created, auth.publicSecurity(ctx, created.record));
    });
    routes.post<{ Body: Body }>('/api/auth/login', async ({ raw, body }, reply) => {
      const ctx = contexts.get(raw)!;
      const login = await auth.login(body ?? {}, ctx);
      return sendLogin(reply, auth, ctx, login, auth.publicSecurity(ctx));
    });
    routes.post<{ Body: Body }>('/api/auth/recover', async ({ raw, body }, reply) => {
      const ctx = contexts.get(raw)!;
      await auth.recoverPassword(body ?? {}, ctx);
      reply.header('Set-Cookie', [auth.clearSessionCookieHeader(ctx), auth.bypassPausedCookieHeader(true, ctx)]);
      return { ok: true };
    });
    routes.post('/api/auth/bypass', async ({ raw }, reply) => {
      const ctx = contexts.get(raw)!;
      return sendLogin(reply, auth, ctx, auth.bypassLogin(ctx));
    });
  });
}
