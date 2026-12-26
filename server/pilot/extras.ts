import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import type { ParsedUrlQuery } from 'node:querystring';

type Body = Record<string, unknown>;
type PublicExtra = { id: string; name: string; source: string };
type PathEntry = { name: string } & ({ savePath: string; destResolved: string } | { error: string });

export interface ExtraQueries {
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

export function registerExtras(routes: FastifyInstance, context: ExtraQueries) {
  routes.get<{ Querystring: ParsedUrlQuery }>('/api/hardlink/probe', async ({ query }) =>
    ({ ok: true, probe: context.probeHardlinkPath(query.path) }));
  routes.get('/api/extras', async () => ({ extras: context.readExtras() }));
  routes.register(async (json) => {
    json.removeAllContentTypeParsers();
    json.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    json.put<{ Body: Body }>('/api/hardlink', async ({ body }) =>
      ({ ok: true, hardlink: context.saveHardlink(body ?? {}) }));
    json.put<{ Params: { id: string }; Body: Body }>('/api/extras/:id/hardlink', async ({ params, body }) =>
      ({ ok: true, extra: context.updateExtraHardlink(params.id, body ?? {}) }));
    json.post<{ Body: Body }>('/api/extras/preview-paths',
      async (request) => context.previewExtraPaths(request.body ?? {}));
    json.post<{ Body: Body }>('/api/extras', async (request, reply) => {
      const extra = await context.addMagnet(request.body ?? {});
      return reply.code(201).send({ ok: true, extra });
    });
  });
  routes.register(async (upload) => {
    upload.removeAllContentTypeParsers();
    upload.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readTorrentJson(payload));
    upload.post<{ Body: Body }>('/api/extras/upload', async (request, reply) => {
      const extra = await context.addTorrentFile(request.body ?? {});
      return reply.code(201).send({ ok: true, extra });
    });
  });
  routes.register(async (withoutBody) => {
    // 刷新可能触发自动硬链接。保留 POST 鉴权，沿用旧入口忽略正文的行为。
    withoutBody.removeAllContentTypeParsers();
    withoutBody.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));
    withoutBody.post('/api/extras/status', async () => context.refreshExtras());
    withoutBody.post<{ Params: { id: string } }>('/api/extras/:id/hardlink', async ({ params }) =>
      context.linkExtra(params.id));
    withoutBody.delete<{ Params: { id: string }; Querystring: ParsedUrlQuery }>('/api/extras/:id',
      async ({ params, query }) => context.deleteExtra(params.id, {
        deleteTorrent: query.deleteTorrent === '1' || query.deleteTorrent === 'true',
        deleteFiles: query.deleteFiles === '1' || query.deleteFiles === 'true',
      }));
  });
}
