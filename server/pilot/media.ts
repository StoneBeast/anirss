import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type Body = Record<string, unknown>;
type Report = { token?: string; rows: readonly unknown[] };

export interface MediaQueries {
  manageMediaTool(action: 'rename' | 'subtitles', apply: boolean, body: Body): Promise<Report>;
  readMediaSubtitleJson(stream: Readable): Promise<Body>;
  manageMediaLibrary(body: Body, apply: boolean): Promise<Report>;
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
    media.post<{ Body: Body }>('/api/media-library/rename/preview', async ({ body }) => context.manageMediaTool('rename', false, body ?? {}));
    media.post<{ Body: Body }>('/api/media-library/rename/apply', async ({ body }) => context.manageMediaTool('rename', true, body ?? {}));
    media.post<{ Body: Body }>('/api/media-library/preview', async ({ body }) => context.manageMediaLibrary(body ?? {}, false));
    media.post<{ Body: Body }>('/api/media-library/apply', async ({ body }) => context.manageMediaLibrary(body ?? {}, true));
    media.post<{ Body: Body }>('/api/media-library/directories', async ({ body }) => context.listMediaDirectories(body ?? {}));
    media.post<{ Body: Body }>('/api/media-library/resolve', async ({ body }) => context.resolveMediaPaths(body ?? {}));
  });
  // 只有字幕导入需要容纳 Base64 文件，其他媒体操作保留默认正文上限。
  routes.register(async (subtitles) => {
    subtitles.removeAllContentTypeParsers();
    subtitles.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readMediaSubtitleJson(payload));
    subtitles.post<{ Body: Body }>('/api/media-library/subtitles/preview', async ({ body }) =>
      context.manageMediaTool('subtitles', false, body ?? {}));
    subtitles.post<{ Body: Body }>('/api/media-library/subtitles/apply', async ({ body }) =>
      context.manageMediaTool('subtitles', true, body ?? {}));
  });
}
