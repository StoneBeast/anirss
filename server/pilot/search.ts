import type { FastifyInstance } from 'fastify';
import type { ParsedUrlQuery } from 'node:querystring';

interface SearchResult {
  query: string;
  baseId: string;
  phase: 'core' | 'full';
  partial: boolean;
  totalEpisodes: number;
  results: readonly unknown[];
}

export interface SearchQueries {
  searchBangumi(input: Pick<ParsedUrlQuery, 'q' | 'baseId' | 'limit' | 'phase'>): Promise<SearchResult>;
  logSearchFailure(message: string): void;
}

export function registerSearch(routes: FastifyInstance, context: SearchQueries) {
  routes.get<{ Querystring: ParsedUrlQuery }>('/api/search', async ({ query }, reply) => {
    // 重复参数保留数组，由引擎统一处理关键词、上限和两阶段缓存。
    const { q, baseId, limit, phase } = query;
    try {
      return { ok: true, ...await context.searchBangumi({ q, baseId, limit, phase }) };
    } catch (error) {
      if (error instanceof Error && 'status' in error && 'code' in error &&
          ((error.status === 504 && error.code === 'SEARCH_TIMEOUT') ||
           (error.status === 502 && (error.code === 'SEARCH_FAILED' || error.code === 'NOT_A_FEED')))) {
        context.logSearchFailure(error.message);
        return reply.code(error.status).send({ error: error.message, code: error.code });
      }
      throw error;
    }
  });
}
