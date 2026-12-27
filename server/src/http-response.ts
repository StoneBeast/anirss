import fs = require('node:fs');
import path = require('node:path');
import zlib = require('node:zlib');
import type { IncomingMessage, ServerResponse, OutgoingHttpHeaders } from 'node:http';
import type { createStateCache } from './state-cache';

interface StaticEntry {
  etag: string;
  buf: Buffer;
  gzip: Buffer | null;
  contentType: string;
  isHtml: boolean;
}

const WWW = path.resolve(__dirname, '..', 'www');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

function baseHeaders(extra: OutgoingHttpHeaders) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    ...(extra || {}),
  };
}

export function sendJson(res: ServerResponse, status: number, obj: unknown, extraHeaders?: OutgoingHttpHeaders) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, baseHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    ...(extraHeaders || {}),
  }));
  res.end(body);
}

export function sendBuffer(res: ServerResponse, status: number, buffer: Buffer, type: string, extraHeaders?: OutgoingHttpHeaders) {
  res.writeHead(status, baseHeaders({
    'Content-Type': type || 'application/octet-stream',
    'Content-Length': buffer.length,
    ...(extraHeaders || {}),
  }));
  res.end(buffer);
}

function acceptsGzip(req: IncomingMessage) {
  return /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
}

export function stateCacheResponse(req: IncomingMessage, res: ServerResponse, readState: ReturnType<typeof createStateCache>) {
  const gzip = acceptsGzip(req);
  const { etag, body } = readState(req.headers['if-none-match'], gzip);
  if (body === null) {
    res.writeHead(304, { ETag: etag, Vary: 'Accept-Encoding' });
    return res.end();
  }
  return sendBuffer(res, 200, body, 'application/json; charset=utf-8', {
    ETag: etag,
    Vary: 'Accept-Encoding',
    ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
  });
}

/** 大 JSON 响应（/api/state 等）：客户端支持时 gzip 传输，体积降到 1/5 左右 */
export function sendJsonGz(req: IncomingMessage, res: ServerResponse, status: number, obj: unknown, extraHeaders?: OutgoingHttpHeaders) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  const headers: OutgoingHttpHeaders = {
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Accept-Encoding',
    ...(extraHeaders || {}),
  };
  if (acceptsGzip(req)) {
    const gz = zlib.gzipSync(body, { level: 6 });
    headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = gz.length;
    res.writeHead(status, baseHeaders(headers));
    return res.end(gz);
  }
  headers['Content-Length'] = body.length;
  res.writeHead(status, baseHeaders(headers));
  return res.end(body);
}

// 静态文件内存缓存：stat 校验 mtime/size 未变就直接复用，
// 文本资源额外预压缩一份 gzip；配合 ETag 让浏览器滚动更新时只走 304。
const STATIC_CACHE = new Map<string, StaticEntry>();
const GZIP_LEVEL = 6;

function staticEtag(st: fs.Stats) {
  return `W/"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
}

function isCompressibleType(type: string) {
  return /^(text\/|application\/(javascript|json))/.test(type) || type === 'image/svg+xml';
}

function respondStatic(req: IncomingMessage, res: ServerResponse, cached: StaticEntry) {
  const inm = req.headers['if-none-match'];
  if (inm && String(inm).split(/\s*,\s*/).includes(cached.etag)) {
    res.writeHead(304, { ETag: cached.etag, Vary: 'Accept-Encoding' });
    return res.end();
  }
  const compressed = acceptsGzip(req) ? cached.gzip : null;
  const body = compressed ?? cached.buf;
  res.writeHead(200, baseHeaders({
    'Content-Type': cached.contentType,
    'Content-Length': body.length,
    ETag: cached.etag,
    Vary: 'Accept-Encoding',
    'Cache-Control': cached.isHtml ? 'no-store' : 'no-cache',
    ...(compressed ? { 'Content-Encoding': 'gzip' } : {}),
    ...(cached.isHtml ? { 'Content-Security-Policy': CSP, 'X-Frame-Options': 'DENY' } : {}),
  }));
  res.end(body);
}

export function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string) {
  let rel = String(pathname || '/').replace(/^\/+/, '');
  if (!rel || rel.endsWith('/')) rel += 'index.html';
  const full = path.resolve(WWW, rel);
  if (full !== WWW && !full.startsWith(WWW + path.sep)) {
    return sendJson(res, 404, { error: 'Not found' });
  }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return sendJson(res, 404, { error: 'Not found' });
    const etag = staticEtag(st);
    const cached = STATIC_CACHE.get(rel);
    if (cached && cached.etag === etag) return respondStatic(req, res, cached);
    fs.readFile(full, (readErr, data) => {
      if (readErr) return sendJson(res, 500, { error: '读取静态文件失败' });
      const ext = path.extname(full).toLowerCase();
      const contentType = MIME[ext] || 'application/octet-stream';
      const entry = {
        etag,
        buf: data,
        contentType,
        isHtml: ext === '.html',
        gzip: isCompressibleType(contentType) ? zlib.gzipSync(data, { level: GZIP_LEVEL }) : null,
      };
      STATIC_CACHE.set(rel, entry);
      respondStatic(req, res, entry);
    });
  });
}
