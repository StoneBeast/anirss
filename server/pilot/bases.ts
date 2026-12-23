import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type JsonObject = Record<string, unknown>;

export interface BaseQueries {
  readBases(): readonly unknown[];
  requireCustomBases(): void;
  readJson(stream: Readable): Promise<JsonObject>;
  createBase(input: JsonObject): { id: string; name: string; url: string; note: string; createdAt: number };
}

export function registerBases(routes: FastifyInstance, context: BaseQueries) {
  routes.get('/api/bases', async () => ({ bases: context.readBases() }));
  routes.register(async (writes) => {
    writes.removeAllContentTypeParsers();
    writes.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    // 在鉴权之后、解析正文之前拒绝内置站点写入。
    writes.post<{ Body: JsonObject }>('/api/bases', {
      onRequest: async () => context.requireCustomBases(),
    }, async (request, reply) => {
      const base = context.createBase(request.body ?? {});
      return reply.code(201).send({ ok: true, base });
    });
  });
}
