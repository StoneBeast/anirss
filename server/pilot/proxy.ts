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

export function registerProxy(routes: FastifyInstance, context: ProxyQueries) {
  routes.register(async (proxy) => {
    proxy.removeAllContentTypeParsers();
    proxy.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    proxy.post<{ Body: JsonObject }>('/api/proxy/test', async (request) => context.testProxy(request.body ?? {}));
    proxy.put<{ Body: JsonObject }>('/api/proxy', async (request) => ({
      ok: true,
      proxy: context.saveProxy(request.body ?? {}),
    }));
  });
}
