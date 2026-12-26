import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type Body = Record<string, unknown>;

export interface MediaQueries {
  readJson(stream: Readable): Promise<Body>;
  resolveMediaPaths(body: Body): { root: string; import: { path?: string; error?: string } };
  listMediaDirectories(body: Body): Promise<{
    current: string; parent: string | null; authorized?: boolean; directories: { name: string; path: string }[];
  }>;
}

export function registerMedia(routes: FastifyInstance, context: MediaQueries) {
  routes.register(async (media) => {
    media.removeAllContentTypeParsers();
    media.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    media.post<{ Body: Body }>('/api/media-library/directories', async ({ body }) => context.listMediaDirectories(body ?? {}));
    media.post<{ Body: Body }>('/api/media-library/resolve', async ({ body }) => context.resolveMediaPaths(body ?? {}));
  });
}
