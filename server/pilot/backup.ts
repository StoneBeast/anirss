import { hardlinkConfig } from './extras';
import { preset } from './paths';
import { publicProxy } from './proxy';
import { Type } from 'typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type Body = Record<string, unknown>;

export interface BackupQueries {
  exportConfig(): Body;
  readImportJson(stream: Readable): Promise<Body>;
  importConfig(body: Body): { ok: true; imported: Body; passwordsCleared: { qb: boolean; proxy: boolean }; totals: Body; note: string };
}

const portableExtra = Type.Object({
  id: Type.String(), name: Type.String(), source: Type.String(),
  hardlink: Type.Object({
    dest: Type.String(), layout: Type.String(), season: Type.Number(), enabled: Type.Boolean(),
    rename: Type.Boolean(), offset: Type.Number(), subOffset: Type.Union([Type.Number(), Type.Null()]),
  }),
}, { additionalProperties: true });
// 导出的是持久化记录，不能复用只包含公开字段的追番和补番模型。
const backup = Type.Object({
  app: Type.Literal('anirss'), version: Type.String(), exportedAt: Type.String(), note: Type.String(),
  qb: Type.Object({ baseUrl: Type.String(), username: Type.String(), skipTlsVerify: Type.Boolean() }),
  proxy: publicProxy, hardlink: hardlinkConfig, paths: Type.Array(preset),
  subs: Type.Array(Type.Object({
    id: Type.String(), enabled: Type.Boolean(), skippedItemKeys: Type.Array(Type.String()),
    seen: Type.Object({}, { additionalProperties: true }),
  }, { additionalProperties: true })),
  extras: Type.Array(portableExtra),
});
const restored = Type.Object({
  ok: Type.Literal(true), note: Type.String(),
  imported: Type.Record(Type.String(), Type.Integer()),
  passwordsCleared: Type.Object({ qb: Type.Boolean(), proxy: Type.Boolean() }),
  totals: Type.Object({ bases: Type.Integer(), paths: Type.Integer(), subs: Type.Integer(), extras: Type.Integer() }),
});

export function registerBackup(routes: FastifyInstance, context: BackupQueries) {
  routes.get('/api/export', { schema: { response: { 200: backup } } }, async (_request, reply) => {
    const data = Buffer.from(JSON.stringify(context.exportConfig(), null, 2), 'utf8');
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return reply.type('application/json; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="anirss-backup-${stamp}.json"`)
      .send(data);
  });
  routes.register(async (imports) => {
    imports.removeAllContentTypeParsers();
    imports.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readImportJson(payload));
    imports.post<{ Body: Body }>('/api/import', { schema: { response: { 200: restored } } }, async ({ body }) => context.importConfig(body ?? {}));
  });
}
