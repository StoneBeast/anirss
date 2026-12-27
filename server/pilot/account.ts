import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { IncomingMessage } from 'node:http';
import type { Readable } from 'node:stream';
import { createAuthorization, type Access, type Source, type Session } from './access';
import { Type } from 'typebox';
import { logoutResponse, okResponse } from './responses';

const security = Type.Object({
  username: Type.String(), initialized: Type.Boolean(), activeSessions: Type.Integer(),
  hasRecoveryCode: Type.Boolean(), recoveryCodeMask: Type.String(), recoveryCodePrompt: Type.Boolean(),
  canGenerateRecoveryCodeWithoutPassword: Type.Boolean(),
  bypass: Type.Object({ enabled: Type.Boolean(), allowlist: Type.Array(Type.String()) }),
  trustedProxies: Type.Array(Type.String()), envTrustedProxies: Type.Array(Type.String()),
  currentClientIp: Type.String(), currentPeerIp: Type.String(), viaTrustedProxy: Type.Boolean(),
});
const identity = { username: Type.String(), csrfToken: Type.String() };
const sessionFields = { ...identity, sessionType: Type.String() };
const login = Type.Object({ ok: Type.Literal(true), ...sessionFields, security });
const bypass = Type.Object({ ok: Type.Literal(true), ...sessionFields });
const statusFields = { corrupt: Type.Literal(false), bypassEligible: Type.Boolean(), bypassPaused: Type.Boolean() };
const statusResponse = Type.Union([
  Type.Object({ corrupt: Type.Literal(true), initialized: Type.Literal(true), authenticated: Type.Literal(false), error: Type.String() }),
  Type.Object({ ...statusFields, initialized: Type.Boolean(), authenticated: Type.Literal(false), ...identity, currentClientIp: Type.String() }),
  Type.Object({ ...statusFields, initialized: Type.Literal(true), authenticated: Type.Literal(true), ...sessionFields, security }),
]);
const settings = Type.Object({ ok: Type.Literal(true), security });
const recovery = Type.Object({ ...settings.properties, recoveryCode: Type.String() });
const revoked = Type.Object({ ok: Type.Literal(true), revoked: Type.Integer({ minimum: 0 }) });

type Body = Record<string, unknown>;
type Login = { username: string; rawToken: string; record: Session };

export interface Account<C> {
  logout(idHash: string, session: Session): { pauseBypass: boolean };
  generateRecoveryCode(body: Body, ctx: C, idHash: string): Promise<string>;
  changePassword(body: Body, ctx: C): Promise<Login>;
  revokeAllSessions(body: Body, ctx: C): Promise<object>;
  updateSecuritySettings(body: Body, ctx: C): Promise<object>;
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

type Host<C> = Access<C> & { auth: Account<C>; readJson(stream: Readable, limit?: number): Promise<Body> };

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
  api.get('/api/auth/status', { schema: { response: { 200: statusResponse } } }, async ({ raw }, reply) => {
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
    routes.post<{ Body: Body }>('/api/auth/setup', { schema: { response: { 201: login } } }, async ({ raw, body }, reply) => {
      const ctx = contexts.get(raw)!;
      const created = await auth.setup(body ?? {}, ctx);
      return sendLogin(reply.code(201), auth, ctx, created, auth.publicSecurity(ctx, created.record));
    });
    routes.post<{ Body: Body }>('/api/auth/login', { schema: { response: { 200: login } } }, async ({ raw, body }, reply) => {
      const ctx = contexts.get(raw)!;
      const login = await auth.login(body ?? {}, ctx);
      return sendLogin(reply, auth, ctx, login, auth.publicSecurity(ctx));
    });
    routes.post<{ Body: Body }>('/api/auth/recover', { schema: okResponse }, async ({ raw, body }, reply) => {
      const ctx = contexts.get(raw)!;
      await auth.recoverPassword(body ?? {}, ctx);
      reply.header('Set-Cookie', [auth.clearSessionCookieHeader(ctx), auth.bypassPausedCookieHeader(true, ctx)]);
      return { ok: true };
    });
    routes.post('/api/auth/bypass', { schema: { response: { 200: bypass } } }, async ({ raw }, reply) => {
      const ctx = contexts.get(raw)!;
      return sendLogin(reply, auth, ctx, auth.bypassLogin(ctx));
    });
  });
}

export function registerSessionAuth<C>(
  api: FastifyInstance, host: Host<C>, sourceFor: (req: IncomingMessage) => Source,
) {
  const { auth } = host;
  api.register(async (routes) => {
    // 与门禁共用本次认证结果，避免重复刷新会话或重新解析网关来源。
    const sessions = new WeakMap<IncomingMessage, { ctx: C; session: Session; idHash: string }>();
    routes.addHook('onRequest', createAuthorization(host, sourceFor, (raw, ctx, session, idHash) => {
      sessions.set(raw, { ctx, session, idHash });
    }));
    routes.removeAllContentTypeParsers();
    routes.addContentTypeParser('*', async (req: FastifyRequest, stream: Readable) => {
      const path = req.routeOptions.url;
      if (path === '/api/auth/logout') return {};
      return host.readJson(stream, path === '/api/auth/security' ? 16384 : 4096);
    });
    routes.get('/api/auth/security', { schema: { response: { 200: settings } } }, async ({ raw }) => {
      const { ctx, session } = sessions.get(raw)!;
      return { ok: true, security: auth.publicSecurity(ctx, session) };
    });
    routes.put<{ Body: Body }>('/api/auth/security', { schema: { response: { 200: settings } } }, async ({ raw, body }) => {
      const { ctx } = sessions.get(raw)!;
      return { ok: true, security: await auth.updateSecuritySettings(body ?? {}, ctx) };
    });
    routes.post<{ Body: Body }>('/api/auth/recovery-code', { schema: { response: { 200: recovery } } }, async ({ raw, body }) => {
      const { ctx, idHash } = sessions.get(raw)!;
      const recoveryCode = await auth.generateRecoveryCode(body ?? {}, ctx, idHash);
      return { ok: true, recoveryCode, security: auth.publicSecurity(ctx) };
    });
    routes.put<{ Body: Body }>('/api/auth/password', { schema: { response: { 200: login } } }, async ({ raw, body }, reply) => {
      const { ctx } = sessions.get(raw)!;
      const updated = await auth.changePassword(body ?? {}, ctx);
      return sendLogin(reply, auth, ctx, updated, auth.publicSecurity(ctx, updated.record));
    });
    routes.post('/api/auth/logout', { schema: logoutResponse }, async ({ raw }, reply) => {
      const { ctx, idHash, session } = sessions.get(raw)!;
      const { pauseBypass } = auth.logout(idHash, session);
      const cookies = [auth.clearSessionCookieHeader(ctx)];
      if (pauseBypass) cookies.push(auth.bypassPausedCookieHeader(true, ctx));
      reply.header('Set-Cookie', cookies);
      return { ok: true, pauseBypass };
    });
    routes.post<{ Body: Body }>('/api/auth/logout-all', { schema: { response: { 200: revoked } } }, async ({ raw, body }, reply) => {
      const { ctx, session } = sessions.get(raw)!;
      const out = await auth.revokeAllSessions(body ?? {}, ctx);
      const cookies = [auth.clearSessionCookieHeader(ctx)];
      if (session.type === 'bypass') cookies.push(auth.bypassPausedCookieHeader(true, ctx));
      reply.header('Set-Cookie', cookies);
      return { ok: true, ...out };
    });
  });
}
