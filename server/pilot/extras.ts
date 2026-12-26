import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type Body = Record<string, unknown>;
type PublicExtra = { id: string; name: string; source: string };
type PathEntry = { name: string } & ({ savePath: string; destResolved: string } | { error: string });

export interface ExtraQueries {
  readJson(stream: Readable): Promise<Body>;
  readTorrentJson(stream: Readable): Promise<Body>;
  addMagnet(input: Body): Promise<PublicExtra>;
  addTorrentFile(input: Body): Promise<PublicExtra>;
  readExtras(): readonly PublicExtra[];
  previewExtraPaths(input: Body): { entries: PathEntry[] };
  refreshExtras(): Promise<{
    ok: boolean; at: number; extras: readonly PublicExtra[]; missing: number; error?: string; hardlinked?: number;
  }>;
}

export function registerExtras(routes: FastifyInstance, context: ExtraQueries) {
  routes.get('/api/extras', async () => ({ extras: context.readExtras() }));
  routes.register(async (json) => {
    json.removeAllContentTypeParsers();
    json.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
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
  });
}
