import http = require('node:http');
import urlmod = require('node:url');
import type { AuthManager } from './auth';
import { sendJson, serveStatic } from './http-response';

type Source = { isSocketGateway: boolean; gatewayPrefix: string };
type Context = ReturnType<AuthManager['resolveContext']>;
type Request = http.IncomingMessage;
type Response = http.ServerResponse;

export interface NextDispatcher {
  dispatch(req: Request, res: Response, pathname: string, source: Source): boolean;
  close(): Promise<void>;
}

interface NativeHandlers {
  auth: Pick<AuthManager, 'resolveContext'>;
  engine: { log(level: 'error', message: string): void };
  handleApi(req: Request, res: Response, pathname: string, query: urlmod.UrlWithParsedQuery['query'], ctx: Context): Promise<unknown>;
}

type Handlers = { gatewayPrefix: string } & (NativeHandlers | { nextApi: NextDispatcher });

const SERVER_TIMEOUTS = {
  headersTimeout: 20 * 1000,
  keepAliveTimeout: 30 * 1000,
  requestTimeout: 120 * 1000,
  connectionsCheckingInterval: 10 * 1000,
};

function handleRequest(req: Request, res: Response, handlers: Handlers, isSocketGateway: boolean) {
  const { gatewayPrefix } = handlers;
  let pathname;
  let parsed;
  try {
    parsed = urlmod.parse(req.url ?? '/', true);
    pathname = decodeURIComponent(parsed.pathname || '/');
  } catch {
    return sendJson(res, 400, { error: '无效的 URL' });
  }

  // 统一网关可能保留前缀，也可能已经剥离；两种都兼容
  let matchedGatewayPrefix = '';
  if (pathname === gatewayPrefix) {
    res.writeHead(302, { Location: `${gatewayPrefix}/` });
    return res.end();
  }
  if (pathname.startsWith(`${gatewayPrefix}/`)) {
    pathname = pathname.slice(gatewayPrefix.length);
    matchedGatewayPrefix = gatewayPrefix;
  } else if (isSocketGateway) {
    matchedGatewayPrefix = gatewayPrefix;
  }

  if (pathname.startsWith('/api/')) {
    const source = { isSocketGateway, gatewayPrefix: matchedGatewayPrefix };
    if ('nextApi' in handlers) {
      if (!handlers.nextApi.dispatch(req, res, pathname, source)) {
        return sendJson(res, 500, { error: '服务器内部错误', code: 'INTERNAL' });
      }
      return;
    }
    const { auth, engine, handleApi } = handlers;
    const ctx = auth.resolveContext(req, source);
    handleApi(req, res, pathname, parsed.query || {}, ctx)
      .catch((e: Error & { status?: number; code?: string; retryAfter?: number }) => {
        const status = Number(e && e.status) || 500;
        if (status >= 500) {
          engine.log('error', `${req.method} ${pathname} -> ${e.message}`);
          console.error(e && e.stack ? e.stack : e);
        }
        if (!res.headersSent) {
          const retryAfter = e?.retryAfter && e.retryAfter > 0 ? e.retryAfter : undefined;
          const extra = retryAfter ? { 'Retry-After': String(retryAfter) } : {};
          sendJson(res, status, {
            error: e && e.message ? e.message : '服务器内部错误',
            code: (e && e.code) || (status >= 500 ? 'INTERNAL' : 'ERROR'),
            ...(retryAfter ? { retryAfter } : {}),
          }, extra);
        } else {
          res.end();
        }
      });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }
  return serveStatic(req, res, pathname);
}

export function createHttpServer(handlers: Handlers, isSocketGateway: boolean) {
  const server = http.createServer({
    connectionsCheckingInterval: SERVER_TIMEOUTS.connectionsCheckingInterval,
  }, (req, res) => handleRequest(req, res, handlers, isSocketGateway));
  server.headersTimeout = SERVER_TIMEOUTS.headersTimeout;
  server.keepAliveTimeout = SERVER_TIMEOUTS.keepAliveTimeout;
  server.requestTimeout = SERVER_TIMEOUTS.requestTimeout;
  return server;
}
