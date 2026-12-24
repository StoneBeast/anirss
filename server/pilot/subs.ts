import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type JsonObject = Record<string, unknown>;
type SubParams = { id: string };
interface PublicSub {
  id: string; name: string; enabled: boolean; seenCount: number; now: number;
}

export interface SubQueries {
  readPublicSubs(): readonly PublicSub[];
  readJson(stream: Readable): Promise<JsonObject>;
  createSub(input: JsonObject): Promise<{ sub: PublicSub; check: unknown; warning: string }>;
  findSub(id: string): void;
  updateSub(id: string, input: JsonObject): PublicSub;
  deleteSub(id: string): void;
}

export function registerSubs(routes: FastifyInstance, context: SubQueries) {
  routes.get('/api/subs', async () => ({ subs: context.readPublicSubs() }));
  routes.register(async (writes) => {
    writes.removeAllContentTypeParsers();
    writes.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    writes.post<{ Body: JsonObject }>('/api/subs', async (request, reply) => {
      const result = await context.createSub(request.body ?? {});
      return reply.code(201).send(result);
    });
    writes.put<{ Params: SubParams; Body: JsonObject }>('/api/subs/:id', {
      // 与旧入口一致，订阅不存在时先报错，再考虑正文解析。
      onRequest: async (request) => { context.findSub(request.params.id); },
    }, async (request) => ({ ok: true, sub: context.updateSub(request.params.id, request.body ?? {}) }));
  });
  routes.register(async (deletes) => {
    deletes.removeAllContentTypeParsers();
    deletes.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));
    deletes.delete<{ Params: SubParams }>('/api/subs/:id', async ({ params }) => {
      context.findSub(params.id);
      context.deleteSub(params.id);
      return { ok: true };
    });
  });
}
