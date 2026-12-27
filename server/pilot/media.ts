import { Type } from 'typebox';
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

const directoryList = Type.Object({
  current: Type.String(), parent: Type.Union([Type.String(), Type.Null()]), authorized: Type.Optional(Type.Boolean()),
  directories: Type.Array(Type.Object({ name: Type.String(), path: Type.String() })),
});
const resolved = Type.Object({
  root: Type.String(),
  import: Type.Union([
    Type.Object({ path: Type.String(), folders: Type.Array(Type.String()) }),
    Type.Object({ error: Type.String() }),
  ]),
});
const row = { source: Type.String(), target: Type.String(), status: Type.String(), reason: Type.String() };
const toolReport = Type.Object({ directory: Type.String(), rows: Type.Array(Type.Object(row)) });
const libraryReport = Type.Object({
  source: Type.String(), library: Type.String(), seriesFolder: Type.String(), seasonFolder: Type.String(),
  folders: Type.Array(Type.String()), destRoot: Type.String(), scanned: Type.Integer(), skipped: Type.Integer(),
  unmatchedSubtitles: Type.Integer(), rows: Type.Array(Type.Object({ ...row, kind: Type.String() })),
});
const toolPreview = Type.Object({ ...toolReport.properties, token: Type.String() });
const libraryPreview = Type.Object({ ...libraryReport.properties, token: Type.String() });

export function registerMedia(routes: FastifyInstance, context: MediaQueries) {
  routes.register(async (media) => {
    media.removeAllContentTypeParsers();
    media.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    media.post<{ Body: Body }>('/api/media-library/rename/preview', { schema: { response: { 200: toolPreview } } }, async ({ body }) => context.manageMediaTool('rename', false, body ?? {}));
    media.post<{ Body: Body }>('/api/media-library/rename/apply', { schema: { response: { 200: toolReport } } }, async ({ body }) => context.manageMediaTool('rename', true, body ?? {}));
    media.post<{ Body: Body }>('/api/media-library/preview', { schema: { response: { 200: libraryPreview } } }, async ({ body }) => context.manageMediaLibrary(body ?? {}, false));
    media.post<{ Body: Body }>('/api/media-library/apply', { schema: { response: { 200: libraryReport } } }, async ({ body }) => context.manageMediaLibrary(body ?? {}, true));
    media.post<{ Body: Body }>('/api/media-library/directories', { schema: { response: { 200: directoryList } } }, async ({ body }) => context.listMediaDirectories(body ?? {}));
    media.post<{ Body: Body }>('/api/media-library/resolve', { schema: { response: { 200: resolved } } }, async ({ body }) => context.resolveMediaPaths(body ?? {}));
  });
  // 只有字幕导入需要容纳 Base64 文件，其他媒体操作保留默认正文上限。
  routes.register(async (subtitles) => {
    subtitles.removeAllContentTypeParsers();
    subtitles.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readMediaSubtitleJson(payload));
    subtitles.post<{ Body: Body }>('/api/media-library/subtitles/preview', { schema: { response: { 200: toolPreview } } }, async ({ body }) =>
      context.manageMediaTool('subtitles', false, body ?? {}));
    subtitles.post<{ Body: Body }>('/api/media-library/subtitles/apply', { schema: { response: { 200: toolReport } } }, async ({ body }) =>
      context.manageMediaTool('subtitles', true, body ?? {}));
  });
}
