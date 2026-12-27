import { Type } from 'typebox';
import { qbStatus } from './qb';
import type { FastifyInstance } from 'fastify';
import type { ParsedUrlQuery } from 'node:querystring';
import { gzipSync } from 'node:zlib';
import { clearDownloadsResponse } from './responses';

export interface DownloadQueries {
  allowRedownload(id: string): { ok: boolean; record: { id: string; dedupe: boolean } };
  retryDownload(id: string): Promise<{ id: string; status: 'ok' | 'duplicate' | 'failed'; error: string }>;
  clearDownloads(): { cleared: number };
  readDownloads(limit: number): readonly unknown[];
  qbStatus(force: boolean): Promise<{ ok: boolean; at: number; error?: string }>;
}

const storedRecord = Type.Object({
  id: Type.String(), status: Type.String(), dedupe: Type.Boolean(),
}, { additionalProperties: true });
export const downloadHistory = Type.Array(Type.Object({
  ...storedRecord.properties, episode: Type.Union([Type.Number(), Type.Null()]),
  episodeLabel: Type.String(), episodeKind: Type.String(),
}, { additionalProperties: true }));
const history = Type.Object({ downloads: downloadHistory });
const allowed = Type.Object({ ok: Type.Literal(true), record: storedRecord });
// 单条下载在发现重复时可直接返回状态和提示，不创建下载记录。
export const submission = Type.Object({
  ok: Type.Boolean(),
  record: Type.Object({
    id: Type.Optional(Type.String()), status: Type.String(), error: Type.String(), dedupe: Type.Optional(Type.Boolean()),
  }, { additionalProperties: true }),
});

export function registerDownloads(routes: FastifyInstance, context: DownloadQueries) {
  routes.get<{ Querystring: ParsedUrlQuery }>('/api/qb/status', { schema: { response: { 200: qbStatus } } }, async ({ query }) => {
    return context.qbStatus(query.force === '1' || query.force === 'true');
  });

  routes.register(async (writes) => {
    // 原生入口忽略下载记录写请求的正文，保留空体及非 JSON 客户端的行为。
    writes.removeAllContentTypeParsers();
    writes.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));
    writes.post<{ Params: { id: string } }>('/api/downloads/:id/retry', { schema: { response: { 200: submission } } }, async ({ params }) => {
      const record = await context.retryDownload(params.id);
      return { ok: record.status === 'ok', record };
    });
    writes.post<{ Params: { id: string } }>('/api/downloads/:id/allow-redownload', { schema: { response: { 200: allowed } } }, async ({ params }) => {
      return context.allowRedownload(params.id);
    });
    writes.delete('/api/downloads', { schema: clearDownloadsResponse }, async () =>
      ({ ok: true, ...context.clearDownloads() }));
  });

  routes.get<{ Querystring: ParsedUrlQuery }>('/api/downloads', { schema: { response: { 200: history } } }, async (request, reply) => {
    const limit = Math.min(1000, Math.max(1, Number(request.query.limit) || 200));
    const result = { downloads: context.readDownloads(limit) };
    reply.header('Vary', 'Accept-Encoding');
    if (!/\bgzip\b/i.test(request.headers['accept-encoding'] || '')) return result;
    const body = gzipSync(JSON.stringify(result), { level: 6 });
    return reply.type('application/json; charset=utf-8').header('Content-Encoding', 'gzip').send(body);
  });
}
