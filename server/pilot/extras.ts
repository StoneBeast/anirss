import { Type } from 'typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import type { ParsedUrlQuery } from 'node:querystring';
import { deleteExtraResponse, removeSubtitlesResponse } from './responses';

type Body = Record<string, unknown>;
type ExtraParams = { id: string };
type SubtitleResult = {
  ok: true; added: readonly { name: string }[]; skipped: readonly { name: string; reason: string }[];
  link: { ok: boolean; linked: number; copied: number; existed: number; conflicts: number; error: string } | null;
};
type PublicExtra = { id: string; name: string; source: string };
type PathEntry = { name: string } & ({ savePath: string; destResolved: string } | { error: string });

export interface ExtraQueries {
  readSubtitleJson(stream: Readable): Promise<Body>;
  uploadSubtitles(id: string, input: Body): Promise<SubtitleResult>;
  fetchSubtitles(id: string, input: Body): Promise<SubtitleResult>;
  removeSubtitles(id: string, input: { name: string | string[]; all: boolean }): { ok: true; removed: number };
  probeHardlinkPath(path: ParsedUrlQuery['path']): { path: string; writable: boolean; message: string };
  saveHardlink(input: Body): { mode: string; defaultDest: string; renamePattern: string };
  updateExtraHardlink(id: string, input: Body): PublicExtra;
  linkExtra(id: string): Promise<{ ok: boolean; result: unknown; extra: PublicExtra }>;
  readJson(stream: Readable): Promise<Body>;
  readTorrentJson(stream: Readable): Promise<Body>;
  addMagnet(input: Body): Promise<PublicExtra>;
  addTorrentFile(input: Body): Promise<PublicExtra>;
  deleteExtra(id: string, options: { deleteTorrent: boolean; deleteFiles: boolean }): Promise<{ ok: true; deletedTorrent: boolean }>;
  readExtras(): readonly PublicExtra[];
  previewExtraPaths(input: Body): { entries: PathEntry[] };
  refreshExtras(): Promise<{
    ok: boolean; at: number; extras: readonly PublicExtra[]; missing: number; error?: string; hardlinked?: number;
  }>;
}

export const publicExtra = Type.Object({
  id: Type.String(), name: Type.String(), source: Type.String(), paused: Type.Boolean(), ok: Type.Boolean(),
  error: Type.String(), episode: Type.Union([Type.Number(), Type.Null()]), episodeLabel: Type.String(),
  episodeKind: Type.String(), libraryId: Type.String(), seriesName: Type.String(),
  subs: Type.Array(Type.Object({ name: Type.String(), label: Type.String(), size: Type.Number(), at: Type.Number() })),
  qb: Type.Union([Type.Object({}, { additionalProperties: true }), Type.Null()]),
  hardlink: Type.Union([Type.Object({
    dest: Type.String(), destResolved: Type.String(), enabled: Type.Boolean(), done: Type.Boolean(),
    rename: Type.Boolean(), offset: Type.Number(), subOffset: Type.Union([Type.Number(), Type.Null()]),
  }, { additionalProperties: true }), Type.Null()]),
}, { additionalProperties: true });
const extraList = Type.Object({ extras: Type.Array(publicExtra) });
const savedExtra = Type.Object({ ok: Type.Literal(true), extra: publicExtra });
const refresh = Type.Object({
  ...extraList.properties, ok: Type.Boolean(), at: Type.Number(), missing: Type.Integer(),
  error: Type.Optional(Type.String()), hardlinked: Type.Optional(Type.Integer()),
});
const paths = Type.Object({
  entries: Type.Array(Type.Union([
    Type.Object({ name: Type.String(), savePath: Type.String(), destResolved: Type.String() }),
    Type.Object({ name: Type.String(), error: Type.String() }),
  ])),
});

export const hardlinkConfig = Type.Object({
  mode: Type.String(), videoExts: Type.String(), subExts: Type.String(), excludeDirs: Type.String(),
  excludeTags: Type.String(), includeFonts: Type.Boolean(), stripRoot: Type.Boolean(),
  renamePattern: Type.String(), defaultDest: Type.String(),
});
const hardlinkSaved = Type.Object({ ok: Type.Literal(true), hardlink: hardlinkConfig });
const probe = Type.Object({
  ok: Type.Literal(true),
  probe: Type.Object({
    path: Type.String(), exists: Type.Boolean(), nearest: Type.String(), writable: Type.Boolean(), message: Type.String(),
    mode: Type.Optional(Type.String()), owner: Type.Optional(Type.String()), ownAcl: Type.Optional(Type.Boolean()),
    euid: Type.Optional(Type.Integer()), egid: Type.Optional(Type.Integer()),
  }),
});
const linkSummary = Type.Object({
  ok: Type.Boolean(), linked: Type.Integer(), copied: Type.Integer(), existed: Type.Integer(),
  conflicts: Type.Integer(), subs: Type.Integer(), error: Type.String(),
});
const linkReport = Type.Object({
  ok: Type.Boolean(), extra: publicExtra,
  result: Type.Object({
    ...linkSummary.properties, files: Type.Integer(), videos: Type.Integer(), missing: Type.Integer(),
    failed: Type.Integer(), bytes: Type.Number(), samples: Type.Array(Type.String()),
  }, { additionalProperties: true }),
});
const subtitlesSaved = Type.Object({
  ok: Type.Literal(true), added: Type.Array(Type.Object({ name: Type.String(), size: Type.Number() })),
  skipped: Type.Array(Type.Object({ name: Type.String(), reason: Type.String() })),
  link: Type.Union([linkSummary, Type.Null()]),
});

export function registerExtras(routes: FastifyInstance, context: ExtraQueries) {
  routes.get<{ Querystring: ParsedUrlQuery }>('/api/hardlink/probe', { schema: { response: { 200: probe } } }, async ({ query }) =>
    ({ ok: true, probe: context.probeHardlinkPath(query.path) }));
  routes.get('/api/extras', { schema: { response: { 200: extraList } } }, async () => ({ extras: context.readExtras() }));
  routes.register(async (json) => {
    json.removeAllContentTypeParsers();
    json.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    json.put<{ Body: Body }>('/api/hardlink', { schema: { response: { 200: hardlinkSaved } } }, async ({ body }) =>
      ({ ok: true, hardlink: context.saveHardlink(body ?? {}) }));
    json.post<{ Params: ExtraParams; Body: Body }>('/api/extras/:id/subs/fetch', { schema: { response: { 200: subtitlesSaved } } }, async ({ params, body }) =>
      context.fetchSubtitles(params.id, body ?? {}));
    json.put<{ Params: ExtraParams; Body: Body }>('/api/extras/:id/hardlink', { schema: { response: { 200: savedExtra } } }, async ({ params, body }) =>
      ({ ok: true, extra: context.updateExtraHardlink(params.id, body ?? {}) }));
    json.post<{ Body: Body }>('/api/extras/preview-paths', { schema: { response: { 200: paths } } },
      async (request) => context.previewExtraPaths(request.body ?? {}));
    json.post<{ Body: Body }>('/api/extras', { schema: { response: { 201: savedExtra } } }, async (request, reply) => {
      const extra = await context.addMagnet(request.body ?? {});
      return reply.code(201).send({ ok: true, extra });
    });
  });
  routes.register(async (upload) => {
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readTorrentJson(payload));
    upload.post<{ Body: Body }>('/api/extras/upload', { schema: { response: { 201: savedExtra } } }, async (request, reply) => {
      const extra = await context.addTorrentFile(request.body ?? {});
      return reply.code(201).send({ ok: true, extra });
    });
  });
  routes.register(async (subtitles) => {
    subtitles.removeAllContentTypeParsers();
    subtitles.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readSubtitleJson(payload));
    subtitles.post<{ Params: ExtraParams; Body: Body }>('/api/extras/:id/subs/upload', { schema: { response: { 200: subtitlesSaved } } }, async ({ params, body }) =>
      context.uploadSubtitles(params.id, body ?? {}));
  });
  routes.register(async (withoutBody) => {
    // 刷新可能触发自动硬链接。保留 POST 鉴权，沿用旧入口忽略正文的行为。
    withoutBody.removeAllContentTypeParsers();
    withoutBody.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));
    withoutBody.post('/api/extras/status', { schema: { response: { 200: refresh } } }, async () => context.refreshExtras());
    withoutBody.post<{ Params: ExtraParams }>('/api/extras/:id/hardlink', { schema: { response: { 200: linkReport } } }, async ({ params }) =>
      context.linkExtra(params.id));
    withoutBody.delete<{ Params: ExtraParams; Querystring: ParsedUrlQuery }>('/api/extras/:id/subs',
      { schema: removeSubtitlesResponse },
      async ({ params, query }) => context.removeSubtitles(params.id, {
        name: query.name || '',
        all: query.all === '1' || query.all === 'true',
      }));
    withoutBody.delete<{ Params: ExtraParams; Querystring: ParsedUrlQuery }>('/api/extras/:id',
      { schema: deleteExtraResponse },
      async ({ params, query }) => context.deleteExtra(params.id, {
        deleteTorrent: query.deleteTorrent === '1' || query.deleteTorrent === 'true',
        deleteFiles: query.deleteFiles === '1' || query.deleteFiles === 'true',
      }));
  });
}
