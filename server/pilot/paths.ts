import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type JsonObject = Record<string, unknown>;

export interface PathQueries {
  readPaths(): readonly unknown[];
  readJson(stream: Readable): Promise<JsonObject>;
  createPath(input: JsonObject): {
    id: string; name: string; root: string; layout: string; isDefault: boolean; createdAt: number;
  };
  setDefaultDownload(input: JsonObject): { libraryId: string };
}

export function registerPaths(routes: FastifyInstance, context: PathQueries) {
  routes.get('/api/paths', async () => ({ paths: context.readPaths() }));
  routes.register(async (writes) => {
    writes.removeAllContentTypeParsers();
    writes.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    writes.post<{ Body: JsonObject }>('/api/paths', async (request, reply) => {
      const path = context.createPath(request.body ?? {});
      return reply.code(201).send({ ok: true, path });
    });
    writes.put<{ Body: JsonObject }>('/api/paths/default-download', async (request) =>
      context.setDefaultDownload(request.body ?? {}));
  });
}
