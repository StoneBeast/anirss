import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

interface ApiError extends FastifyError {
  status?: number;
  retryAfter?: number;
}

export function sendError(error: ApiError, _request: FastifyRequest, reply: FastifyReply) {
  const status = error.status ?? error.statusCode ?? 500;
  if (!Number.isInteger(status) || status < 400 || status > 599) {
    return reply.code(500).send({ error: '服务器内部错误', code: 'INTERNAL' });
  }
  const body = status >= 500
    ? { error: '服务器内部错误', code: error.status ? error.code || 'INTERNAL' : 'INTERNAL' }
    : { error: error.message, code: error.code || 'ERROR' };
  const retryAfter = error.retryAfter;
  if (retryAfter && Number.isFinite(retryAfter) && retryAfter > 0) {
    reply.header('Retry-After', String(retryAfter));
    return reply.code(status).send({ ...body, retryAfter });
  }
  return reply.code(status).send(body);
}
