import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import { Type } from 'typebox';
import { errorStatus } from './errors';

const episode = Type.Union([Type.Number(), Type.Null()]);
const guess = Type.Object({
  input: Type.String(), episode, from: episode, to: episode,
  kind: Type.String(), label: Type.String(), source: Type.String(),
});
const resolved = Type.Object({
  ok: Type.Literal(true), url: Type.String(), name: Type.String(), feedTitle: Type.String(),
  meta: Type.Union([Type.Object({}, { additionalProperties: true }), Type.Null()]),
});
export const feedItems = Type.Array(Type.Object({
  key: Type.String(), title: Type.String(), link: Type.String(), torrentUrl: Type.String(),
  pubDate: Type.Number(), pubDateText: Type.String(), size: Type.Number(), description: Type.String(),
  matched: Type.Boolean(), reason: Type.String(), downloadable: Type.Boolean(), seen: Type.Boolean(),
  skipped: Type.Boolean(), downloaded: Type.Boolean(), episode, episodeLabel: Type.String(), episodeKind: Type.String(),
}, { additionalProperties: true }));
export const previewResult = Type.Object({
  url: Type.String(), feedTitle: Type.String(), fetchedAt: Type.Number(), total: Type.Integer(),
  matched: Type.Integer(), truncated: Type.Boolean(), items: feedItems,
});

type JsonObject = Record<string, unknown>;

export interface PreviewResult {
  url: string;
  feedTitle: string;
  fetchedAt: number;
  total: number;
  matched: number;
  truncated: boolean;
  items: readonly unknown[];
}

export interface PreviewQueries {
  readJson(stream: Readable): Promise<JsonObject>;
  resolveName(input: JsonObject): Promise<{ url: string; name: string; feedTitle: string; meta: JsonObject | null }>;
  guessEpisode(text: unknown): { results: Array<{
    input: string; episode: number | null; from: number | null; to: number | null;
    kind: string; label: string; source: string;
  }> };
  previewInput(input: JsonObject): Promise<PreviewResult>;
  logPreviewFailure(message: string): void;
}

export function sendPreviewError(error: unknown, reply: FastifyReply, logFailure: (message: string) => void) {
  const status = errorStatus(error) ?? 500;
  if (status >= 500) {
    // 仅保留解析器的固定提示，避免回显上游响应片段。
    if (status === 502 && error instanceof Error && 'code' in error && error.code === 'NOT_A_FEED') {
      logFailure(error.message);
      return reply.code(status).send({ error: error.message, code: error.code });
    }
    logFailure(`预览失败（HTTP ${status}）`);
  }
  throw error;
}

export function registerPreview(routes: FastifyInstance, context: PreviewQueries) {
  routes.register(async (preview) => {
    preview.removeAllContentTypeParsers();
    preview.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    preview.post<{ Body: JsonObject }>('/api/resolve', {
      schema: { response: { 200: resolved } },
    }, async (request) => ({
      ok: true, ...await context.resolveName(request.body ?? {}),
    }));
    preview.post<{ Body: JsonObject }>('/api/guess-episode', {
      schema: { response: { 200: Type.Object({ ok: Type.Literal(true), results: Type.Array(guess) }) } },
    }, async (request) => ({
      ok: true, ...context.guessEpisode(request.body?.text),
    }));
    preview.post<{ Body: JsonObject }>('/api/preview', {
      schema: { response: { 200: previewResult } },
    }, async (request, reply) => {
      try {
        return await context.previewInput(request.body ?? {});
      } catch (error) {
        return sendPreviewError(error, reply, context.logPreviewFailure);
      }
    });
  });
}
