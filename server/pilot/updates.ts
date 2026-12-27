import { Type } from 'typebox';
import type { FastifyInstance } from 'fastify';

export interface UpdateQueries {
  checkForUpdates(): Promise<{ latestVersion: string; updateAvailable: boolean; releaseUrl: string }>;
  logUpdateFailure(message: string): void;
}

const release = Type.Object({
  latestVersion: Type.String(), updateAvailable: Type.Boolean(), releaseUrl: Type.String(),
});

export function registerUpdates(routes: FastifyInstance, context: UpdateQueries) {
  routes.register(async (updates) => {
    // 旧接口只触发检查，不读取请求体。该规则仅作用于这个子插件。
    updates.removeAllContentTypeParsers();
    updates.addContentTypeParser('*', (_request, _payload, done) => done(null, undefined));
    updates.post('/api/updates/check', {
      schema: { response: {
        200: release,
        502: Type.Object({ error: Type.String(), code: Type.String() }, { additionalProperties: true }),
      } },
    }, async (_request, reply) => {
      try {
        return await context.checkForUpdates();
      } catch (error) {
        // 更新检查器将上游异常包装为固定提示，不返回原始 cause。
        if (error instanceof Error && 'status' in error && error.status === 502 &&
            'code' in error && error.code === 'UPDATE_CHECK_FAILED') {
          context.logUpdateFailure(error.message);
          return reply.code(502).send({ error: error.message, code: error.code });
        }
        throw error;
      }
    });
  });
}
