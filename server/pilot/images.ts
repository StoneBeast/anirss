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

export function registerImages(routes: FastifyInstance, context: ImageQueries) {
  routes.get<{ Params: { id: string } }>('/api/cover/:id', async ({ params }, reply) => {
    return sendImage(reply, await context.getCover(params.id));
  });
  routes.get<{ Querystring: ParsedUrlQuery }>('/api/image', async ({ query }, reply) => {
    return sendImage(reply, await context.fetchImage(query.url));
  });
}
