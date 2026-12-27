import { okResponse } from './responses';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import { Type, type Static } from 'typebox';

type JsonObject = Record<string, unknown>;

// 旧预设迁移失败时只有 path，历史创建时间由存储层原样返回。
export const preset = Type.Object({
  id: Type.String(), name: Type.String(), layout: Type.String(), isDefault: Type.Boolean(),
  root: Type.Optional(Type.String()), path: Type.Optional(Type.String()), createdAt: Type.Optional(Type.Unknown()),
}, { additionalProperties: true });
type Preset = Static<typeof preset>;
const saved = Type.Object({ ok: Type.Literal(true), path: preset });

export interface PathQueries {
  readPaths(): readonly Preset[];
  readJson(stream: Readable): Promise<JsonObject>;
  createPath(input: JsonObject): Preset;
  findPath(id: string): Preset;
  updatePath(item: Preset, input: JsonObject): Preset;
  deletePath(item: Preset): void;
  setDefaultDownload(input: JsonObject): { libraryId: string };
}

export function registerPaths(routes: FastifyInstance, context: PathQueries) {
  routes.get('/api/paths', {
    schema: { response: { 200: Type.Object({ paths: Type.Array(preset) }) } },
  }, async () => ({ paths: context.readPaths() }));
  routes.register(async (deletes) => {
    deletes.removeAllContentTypeParsers();
    deletes.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));
    deletes.delete<{ Params: { id: string } }>('/api/paths/:id', { schema: okResponse }, async ({ params }) => {
      context.deletePath(context.findPath(params.id));
      return { ok: true };
    });
  });
  routes.register(async (writes) => {
    writes.removeAllContentTypeParsers();
    writes.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    // 与旧入口一致，先查找预设，再读取正文。
    const targets = new WeakMap<FastifyRequest, Preset>();
    writes.put<{ Params: { id: string }; Body: JsonObject }>('/api/paths/:id', {
      schema: { response: { 200: saved } },
      onRequest: async (request) => {
        targets.set(request, context.findPath(request.params.id));
      },
    }, async (request) => ({ ok: true, path: context.updatePath(targets.get(request)!, request.body ?? {}) }));
    writes.post<{ Body: JsonObject }>('/api/paths', { schema: { response: { 201: saved } } }, async (request, reply) => {
      const path = context.createPath(request.body ?? {});
      return reply.code(201).send({ ok: true, path });
    });
    writes.put<{ Body: JsonObject }>('/api/paths/default-download', {
      schema: { response: { 200: Type.Object({ libraryId: Type.String() }) } },
    }, async (request) => context.setDefaultDownload(request.body ?? {}));
  });
}
