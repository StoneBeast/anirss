import { Type } from 'typebox';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { ParsedUrlQuery } from 'node:querystring';

interface ImageData {
  buffer: Buffer;
  contentType: string;
}

export interface ImageQueries {
  getCover(id: string): Promise<ImageData>;
  fetchImage(url: ParsedUrlQuery['url']): Promise<ImageData>;
}

function sendImage(reply: FastifyReply, image: ImageData) {
  return reply.header('Cache-Control', 'private, no-store')
    .header('Content-Security-Policy', 'sandbox')
    .type(image.contentType || 'application/octet-stream')
    .send(image.buffer);
}

// 原样发送 Buffer，具体图片类型由上游 Content-Type 决定。
const imageBody = Type.String({ format: 'binary' });

export function registerImages(routes: FastifyInstance, context: ImageQueries) {
  routes.get<{ Params: { id: string } }>('/api/cover/:id', { schema: { response: { 200: imageBody } } }, async ({ params }, reply) => {
    return sendImage(reply, await context.getCover(params.id));
  });
  routes.get<{ Querystring: ParsedUrlQuery }>('/api/image', { schema: { response: { 200: imageBody } } }, async ({ query }, reply) => {
    return sendImage(reply, await context.fetchImage(query.url));
  });
}
