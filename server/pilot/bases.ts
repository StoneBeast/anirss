import { okResponse } from './responses';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import { Type, type Static } from 'typebox';

type JsonObject = Record<string, unknown>;

// 自定义站点在加载时保留扩展字段，不强制转换旧记录的创建时间。
export const site = Type.Object({
  id: Type.String(), name: Type.String(), url: Type.String(), note: Type.String(),
  createdAt: Type.Optional(Type.Unknown()),
}, { additionalProperties: true });
type Base = Static<typeof site>;
const created = Type.Object({ ok: Type.Literal(true), base: site });
const updated = Type.Object({ ...created.properties, affected: Type.Integer({ minimum: 0 }) });

export interface BaseQueries {
  readBases(): readonly Base[];
  requireCustomBases(): void;
  readJson(stream: Readable): Promise<JsonObject>;
  createBase(input: JsonObject): Base;
  findBase(id: string): Base;
  deleteBase(base: Base): void;
  updateBase(base: Base, input: JsonObject): { ok: true; base: Base; affected: number };
}

export function registerBases(routes: FastifyInstance, context: BaseQueries) {
  routes.get('/api/bases', {
    schema: { response: { 200: Type.Object({ bases: Type.Array(site) }) } },
  }, async () => ({ bases: context.readBases() }));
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
      schema: { response: { 200: updated } },
      onRequest: async (request) => {
        context.requireCustomBases();
        targets.set(request, context.findBase(request.params.id));
      },
    }, async (request) => context.updateBase(targets.get(request)!, request.body ?? {}));
    // 在鉴权之后、解析正文之前拒绝内置站点写入。
    writes.post<{ Body: JsonObject }>('/api/bases', {
      schema: { response: { 201: created } },
      onRequest: async () => context.requireCustomBases(),
    }, async (request, reply) => {
      const base = context.createBase(request.body ?? {});
      return reply.code(201).send({ ok: true, base });
    });
  });
}
