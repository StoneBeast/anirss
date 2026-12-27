import { Type } from 'typebox';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';

type JsonObject = Record<string, unknown>;

export interface QbQueries {
  readJson(stream: Readable): Promise<JsonObject>;
  saveQb(input: JsonObject): {
    baseUrl: string; username: string; hasPassword: boolean; skipTlsVerify: boolean;
    verifiedAt: number; lastTest: JsonObject | null; passwordCleared: boolean;
  };
  testQb(input: JsonObject): Promise<{
    ok: true; version: string; webapi: string; defaultSavePath: string; baseUrl: string;
  }>;
  logQbFailure(message: string): void;
}

const connectionErrors = new Set([
  'QB_TOO_LARGE', 'QB_NETWORK', 'QB_FORBIDDEN', 'QB_LOGIN', 'QB_BANNED',
  'QB_AUTH', 'QB_HTTP', 'QB_BAD_JSON', 'QB_EMPTY_VERSION',
]);

export const publicQb = Type.Object({
  baseUrl: Type.String(), username: Type.String(), hasPassword: Type.Boolean(), skipTlsVerify: Type.Boolean(),
  verifiedAt: Type.Number(), lastTest: Type.Union([Type.Object({}, { additionalProperties: true }), Type.Null()]),
});
const savedQb = Type.Object({
  ok: Type.Literal(true), qb: Type.Object({ ...publicQb.properties, passwordCleared: Type.Boolean() }),
});
const testedQb = Type.Object({
  ok: Type.Literal(true), version: Type.String(), webapi: Type.String(), defaultSavePath: Type.String(), baseUrl: Type.String(),
});
export const qbStatus = Type.Union([
  Type.Object({ ok: Type.Literal(false), at: Type.Number(), error: Type.String() }),
  Type.Object({
    ok: Type.Literal(true), at: Type.Number(), version: Type.String(), webapi: Type.String(),
    dlSpeed: Type.Number(), upSpeed: Type.Number(), dlTotal: Type.Number(), upTotal: Type.Number(),
    connectionStatus: Type.String(), activeCount: Type.Integer(), fetchedAt: Type.Number(),
    active: Type.Array(Type.Object({
      hash: Type.String(), name: Type.String(), size: Type.Number(), progress: Type.Number(),
      dlspeed: Type.Number(), upspeed: Type.Number(), state: Type.String(), eta: Type.Number(), savePath: Type.String(),
    })),
  }),
]);

export function registerQb(routes: FastifyInstance, context: QbQueries) {
  routes.register(async (qb) => {
    // 沿用宿主的流式字节上限和空正文规则，仅在鉴权后读取一次。
    qb.removeAllContentTypeParsers();
    qb.addContentTypeParser('*', async (_request: FastifyRequest, payload: Readable) => context.readJson(payload));
    qb.put<{ Body: JsonObject }>('/api/qb/config', { schema: { response: { 200: savedQb } } }, async (request) => ({
      ok: true,
      qb: context.saveQb(request.body ?? {}),
    }));
    qb.post<{ Body: JsonObject }>('/api/qb/test', { schema: { response: { 200: testedQb } } }, async (request, reply) => {
      try {
        return await context.testQb(request.body ?? {});
      } catch (error) {
        if (error instanceof Error && 'status' in error && 'code' in error &&
            typeof error.code === 'string' &&
            ((error.status === 502 && connectionErrors.has(error.code)) ||
             (error.status === 504 && error.code === 'QB_TIMEOUT'))) {
          context.logQbFailure(error.message);
          return reply.code(error.status).send({ error: error.message, code: error.code });
        }
        throw error;
      }
    });
  });
}
