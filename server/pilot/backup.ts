import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type Body = Record<string, unknown>;

export interface BackupQueries {
  exportConfig(): Body;
  readImportJson(stream: Readable): Promise<Body>;
  importConfig(body: Body): { ok: true; imported: Body; passwordsCleared: { qb: boolean; proxy: boolean }; totals: Body; note: string };
}

export function registerBackup(routes: FastifyInstance, context: BackupQueries) {
  routes.get('/api/export', async (_request, reply) => {
    const data = Buffer.from(JSON.stringify(context.exportConfig(), null, 2), 'utf8');
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return reply.type('application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="anirss-backup-${stamp}.json"`)
      .send(data);
  });
  routes.register(async (imports) => {
    imports.removeAllContentTypeParsers();
    imports.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readImportJson(payload));
    imports.post<{ Body: Body }>('/api/import', async ({ body }) => context.importConfig(body ?? {}));
  });
}
