import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import { errorStatus } from './errors';

type JsonObject = Record<string, unknown>;

export interface PreviewQueries {
  readJson(stream: Readable): Promise<JsonObject>;
  previewInput(input: JsonObject): Promise<{
    url: string;
    feedTitle: string;
    fetchedAt: number;
    total: number;
    matched: number;
    truncated: boolean;
    items: readonly unknown[];
  }>;
  logPreviewFailure(message: string): void;
}

export function registerPreview(routes: FastifyInstance, context: PreviewQueries) {
  routes.register(async (preview) => {
    preview.removeAllContentTypeParsers();
    preview.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    preview.post<{ Body: JsonObject }>('/api/preview', async (request, reply) => {
      try {
        return await context.previewInput(request.body ?? {});
      } catch (error) {
        const status = errorStatus(error) ?? 500;
        if (status >= 500) {
          // 仅保留解析器的固定提示，避免回显上游响应片段。
          if (status === 502 && error instanceof Error && 'code' in error && error.code === 'NOT_A_FEED') {
            context.logPreviewFailure(error.message);
            return reply.code(status).send({ error: error.message, code: error.code });
          }
          context.logPreviewFailure(`预览失败（HTTP ${status}）`);
        }
        throw error;
      }
    });
  });
}
