import { checkAllResponse, okResponse } from './responses';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import { Type, type Static } from 'typebox';
import { feedItems, sendPreviewError, type PreviewResult } from './preview';

const cacheFields = { at: Type.Number(), feedTitle: Type.String(), items: feedItems };
const cachedItems = Type.Union([
  Type.Object({ cached: Type.Literal(false), ...cacheFields }),
  Type.Object({ cached: Type.Literal(true), ...cacheFields, total: Type.Integer(), truncated: Type.Boolean() }),
]);
const skippedItem = Type.Object({
  item: Type.Object({ key: Type.String(), skipped: Type.Boolean(), seen: Type.Boolean() }),
});

type JsonObject = Record<string, unknown>;
type SubParams = { id: string };
type SubRef = { id: string; enabled?: boolean };
const checkResult = Type.Object({
  subId: Type.String(), feedTitle: Type.String(), at: Type.Number(), total: Type.Integer(), newCount: Type.Integer(),
  matchedCount: Type.Integer(), skippedCount: Type.Integer(), downloaded: Type.Integer(), duplicates: Type.Integer(),
  failed: Type.Integer(), seedOnly: Type.Boolean(), durationMs: Type.Number(), truncated: Type.Boolean(), items: feedItems,
});
type CheckResult = Static<typeof checkResult>;
const checked = { response: { 200: checkResult } };
interface PublicSub {
  id: string; name: string; enabled: boolean; seenCount: number; now: number;
}

export interface SubQueries {
  checkAll(): { started: number; total: number; queued: number; checking: number };
  readPublicSubs(): readonly PublicSub[];
  getCachedItems(id: string):
    | { cached: false; at: 0; feedTitle: ''; items: [] }
    | { cached: true; at: number; feedTitle: string; items: readonly unknown[]; total: number; truncated: boolean };
  readJson(stream: Readable): Promise<JsonObject>;
  createSub(input: JsonObject): Promise<{ sub: PublicSub; check: unknown; warning: string }>;
  findSub(id: string): SubRef;
  setSubItemSkipped(sub: SubRef, key: unknown, skipped: unknown): Promise<{ key: string; skipped: boolean; seen: boolean }>;
  checkSub(sub: SubRef, options: { download: boolean; includeExisting: boolean }): Promise<CheckResult>;
  downloadFromSub(id: string, key: unknown, options: { force: boolean }): Promise<{
    status: 'ok' | 'duplicate' | 'failed'; error: string;
  }>;
  refreshSubMeta(id: string, options: { throwOnError: true }): Promise<PublicSub>;
  downloadExisting(id: string): Promise<CheckResult>;
  previewSub(id: string): Promise<PreviewResult & { sub: PublicSub; newCount: number }>;
  logSubPreviewFailure(message: string): void;
  resetSub(id: string): PublicSub & { clearedRecords: number };
  toggleSub(id: string, enabled: boolean): PublicSub;
  updateSub(id: string, input: JsonObject): PublicSub;
  deleteSub(id: string): void;
}

export function registerSubs(routes: FastifyInstance, context: SubQueries) {
  routes.get('/api/subs', async () => ({ subs: context.readPublicSubs() }));
  routes.get<{ Params: SubParams }>('/api/subs/:id/items', {
    schema: { response: { 200: cachedItems } },
  }, async ({ params }) => context.getCachedItems(params.id));
  routes.register(async (writes) => {
    writes.removeAllContentTypeParsers();
    writes.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    writes.post<{ Body: JsonObject }>('/api/subs', async (request, reply) => {
      const result = await context.createSub(request.body ?? {});
      return reply.code(201).send(result);
    });
    const pending = new WeakMap<FastifyRequest, SubRef>();
    // 旧入口在读取正文前查找订阅，后续操作沿用同一引用。
    const loadSub = async (request: FastifyRequest<{ Params: SubParams }>) => {
      pending.set(request, context.findSub(request.params.id));
    };
    writes.post<{ Params: SubParams; Body: JsonObject }>('/api/subs/:id/check', {
      schema: checked,
      onRequest: loadSub,
    }, async (request) => {
      const { download, includeExisting } = request.body ?? {};
      return context.checkSub(pending.get(request)!, {
        download: download === undefined || !!download,
        includeExisting: includeExisting === true,
      });
    });
    writes.put<{ Params: SubParams; Body: JsonObject }>('/api/subs/:id/skip-item', {
      schema: { response: { 200: skippedItem } },
      onRequest: loadSub,
    }, async (request) => {
      const { key, skipped } = request.body ?? {};
      return { item: await context.setSubItemSkipped(pending.get(request)!, key, skipped) };
    });
    writes.post<{ Params: SubParams; Body: JsonObject }>('/api/subs/:id/toggle', {
      onRequest: loadSub,
    }, async (request) => {
      const value = request.body?.enabled;
      const enabled = value === undefined ? pending.get(request)!.enabled === false : !!value;
      return { ok: true, sub: context.toggleSub(request.params.id, enabled) };
    });
    writes.post<{ Params: SubParams; Body: JsonObject }>('/api/subs/:id/download', {
      onRequest: async (request) => { context.findSub(request.params.id); },
    }, async (request) => {
      const { key, force } = request.body ?? {};
      const record = await context.downloadFromSub(request.params.id, key, { force: !!force });
      return { ok: record.status !== 'failed', record };
    });
    writes.put<{ Params: SubParams; Body: JsonObject }>('/api/subs/:id', {
      // 与旧入口一致，订阅不存在时先报错，再考虑正文解析。
      onRequest: async (request) => { context.findSub(request.params.id); },
    }, async (request) => ({ ok: true, sub: context.updateSub(request.params.id, request.body ?? {}) }));
  });
  routes.register(async (withoutBody) => {
    withoutBody.removeAllContentTypeParsers();
    withoutBody.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));
    withoutBody.post('/api/check-all', { schema: checkAllResponse }, async (_request, reply) => {
      return reply.code(202).send({ ok: true, ...context.checkAll() });
    });
    withoutBody.post<{ Params: SubParams }>('/api/subs/:id/preview', async ({ params }, reply) => {
      context.findSub(params.id);
      try {
        return await context.previewSub(params.id);
      } catch (error) {
        return sendPreviewError(error, reply, context.logSubPreviewFailure);
      }
    });
    withoutBody.post<{ Params: SubParams }>('/api/subs/:id/download-existing', { schema: checked }, async ({ params }) => {
      context.findSub(params.id);
      return context.downloadExisting(params.id);
    });
    withoutBody.post<{ Params: SubParams }>('/api/subs/:id/meta', async ({ params }) => {
      context.findSub(params.id);
      const sub = await context.refreshSubMeta(params.id, { throwOnError: true });
      return { ok: true, sub };
    });
    withoutBody.post<{ Params: SubParams }>('/api/subs/:id/reset', async ({ params }) => {
      context.findSub(params.id);
      return { ok: true, sub: context.resetSub(params.id) };
    });
    withoutBody.delete<{ Params: SubParams }>('/api/subs/:id', { schema: okResponse }, async ({ params }) => {
      context.findSub(params.id);
      context.deleteSub(params.id);
      return { ok: true };
    });
  });
}
