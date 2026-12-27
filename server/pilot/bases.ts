import { okResponse } from './responses';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type JsonObject = Record<string, unknown>;

interface Base { id: string; name: string; url: string; note: string; createdAt: number }

export interface BaseQueries {
  readBases(): readonly unknown[];
  requireCustomBases(): void;
  readJson(stream: Readable): Promise<JsonObject>;
  createBase(input: JsonObject): Base;
  findBase(id: string): Base;
  deleteBase(base: Base): void;
  updateBase(base: Base, input: JsonObject): { ok: true; base: Base; affected: number };
}

export function registerBases(routes: FastifyInstance, context: BaseQueries) {
  routes.get('/api/bases', async () => ({ bases: context.readBases() }));
  routes.register(async (deletes) => {
    // 删除不读取正文，避免无效 JSON 改变旧接口的结果。
    deletes.removeAllContentTypeParsers();
    deletes.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));
    deletes.delete<{ Params: { id: string } }>('/api/bases/:id', { schema: okResponse }, async ({ params }) => {
      context.requireCustomBases();
      context.deleteBase(context.findBase(params.id));
      return { ok: true };
    });
  });
  routes.register(async (writes) => {
    writes.removeAllContentTypeParsers();
    writes.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    // 与原入口一致，在读取正文前查找站点，并在本次请求中保留该对象。
    const targets = new WeakMap<FastifyRequest, Base>();
    writes.put<{ Params: { id: string }; Body: JsonObject }>('/api/bases/:id', {
      onRequest: async (request) => {
        context.requireCustomBases();
        targets.set(request, context.findBase(request.params.id));
      },
    }, async (request) => context.updateBase(targets.get(request)!, request.body ?? {}));
    // 在鉴权之后、解析正文之前拒绝内置站点写入。
    writes.post<{ Body: JsonObject }>('/api/bases', {
      onRequest: async () => context.requireCustomBases(),
    }, async (request, reply) => {
      const base = context.createBase(request.body ?? {});
      return reply.code(201).send({ ok: true, base });
    });
  });
}
