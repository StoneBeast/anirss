import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

interface ApiError extends FastifyError {
  status?: number;
  retryAfter?: number;
}

export function errorStatus(error: unknown) {
  if (!error || typeof error !== 'object') return 500;
  const status = ('status' in error ? error.status : undefined) ??
    ('statusCode' in error ? error.statusCode : undefined) ?? 500;
  return typeof status === 'number' && Number.isInteger(status) && status >= 400 && status <= 599
    ? status : undefined;
}

export function sendError(error: ApiError, _request: FastifyRequest, reply: FastifyReply) {
  const status = errorStatus(error);
  if (status === undefined) {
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
