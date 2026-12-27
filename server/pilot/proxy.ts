import { Type } from 'typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type JsonObject = Record<string, unknown>;

interface PublicProxy {
  enabled: boolean; type: string; host: string; port: number; username: string;
  hasPassword: boolean; noProxy: string; skipTlsVerify: boolean;
  scopes: readonly string[];
  configured: boolean; label: string;
}

export interface ProxyQueries {
  readJson(stream: Readable): Promise<JsonObject>;
  saveProxy(input: JsonObject): PublicProxy & { passwordCleared: boolean };
  testProxy(input: JsonObject): Promise<{
    ok: boolean; at: number; url: string; finalUrl?: string; status: number;
    bytes: number; durationMs: number; proxy: PublicProxy; error: string;
  }>;
}

export const publicProxy = Type.Object({
  enabled: Type.Boolean(), type: Type.String(), host: Type.String(), port: Type.Number(), username: Type.String(),
  hasPassword: Type.Boolean(), noProxy: Type.String(), skipTlsVerify: Type.Boolean(),
  scopes: Type.Optional(Type.Array(Type.String())), configured: Type.Boolean(), label: Type.String(),
});
const savedProxy = Type.Object({
  ok: Type.Literal(true), proxy: Type.Object({ ...publicProxy.properties, passwordCleared: Type.Boolean() }),
});
const testedProxy = Type.Object({
  ok: Type.Boolean(), at: Type.Number(), url: Type.String(), finalUrl: Type.Optional(Type.String()),
  status: Type.Integer(), bytes: Type.Number(), durationMs: Type.Number(), proxy: publicProxy, error: Type.String(),
});

export function registerProxy(routes: FastifyInstance, context: ProxyQueries) {
  routes.register(async (proxy) => {
    proxy.removeAllContentTypeParsers();
    proxy.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    proxy.post<{ Body: JsonObject }>('/api/proxy/test', { schema: { response: { 200: testedProxy } } }, async (request) => context.testProxy(request.body ?? {}));
    proxy.put<{ Body: JsonObject }>('/api/proxy', { schema: { response: { 200: savedProxy } } }, async (request) => ({
      ok: true,
      proxy: context.saveProxy(request.body ?? {}),
    }));
  });
}
