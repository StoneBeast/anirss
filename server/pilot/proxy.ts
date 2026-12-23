import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type JsonObject = Record<string, unknown>;

export interface ProxyQueries {
  readJson(stream: Readable): Promise<JsonObject>;
  saveProxy(input: JsonObject): {
    enabled: boolean; type: string; host: string; port: number; username: string;
    hasPassword: boolean; noProxy: string; skipTlsVerify: boolean;
    configured: boolean; label: string; passwordCleared: boolean;
  };
}

export function registerProxy(routes: FastifyInstance, context: ProxyQueries) {
  routes.register(async (proxy) => {
    proxy.removeAllContentTypeParsers();
    proxy.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    proxy.put<{ Body: JsonObject }>('/api/proxy', async (request) => ({
      ok: true,
      proxy: context.saveProxy(request.body ?? {}),
    }));
  });
}
