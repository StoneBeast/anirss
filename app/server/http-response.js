// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.sendJson = sendJson;
exports.sendBuffer = sendBuffer;
exports.stateCacheResponse = stateCacheResponse;
exports.sendJsonGz = sendJsonGz;
exports.serveStatic = serveStatic;
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const WWW = path.resolve(__dirname, '..', 'www');
const MIME = {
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
function baseHeaders(extra) {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cache-Control': 'no-store',
    ...(extra || {}),
  };
}
function sendJson(res, status, obj, extraHeaders) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, baseHeaders({
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    ...(extraHeaders || {}),
  }));
  res.end(body);
}
function sendBuffer(res, status, buffer, type, extraHeaders) {
  res.writeHead(status, baseHeaders({
    'Content-Type': type || 'application/octet-stream',
    'Content-Length': buffer.length,
    ...(extraHeaders || {}),
  }));
  res.end(buffer);
}
function acceptsGzip(req) {
  return /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''));
}
function stateCacheResponse(req, res, readState) {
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
function sendJsonGz(req, res, status, obj, extraHeaders) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  const headers = {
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
const STATIC_CACHE = new Map();
const GZIP_LEVEL = 6;
function staticEtag(st) {
  return `W/"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
}
function isCompressibleType(type) {
  return /^(text\/|application\/(javascript|json))/.test(type) || type === 'image/svg+xml';
}
function respondStatic(req, res, cached) {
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
function serveStatic(req, res, pathname) {
  let rel = String(pathname || '/').replace(/^\/+/, '');
  if (!rel || rel.endsWith('/')) {rel += 'index.html';}
  const full = path.resolve(WWW, rel);
  if (full !== WWW && !full.startsWith(WWW + path.sep)) {
    return sendJson(res, 404, { error: 'Not found' });
  }
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) {return sendJson(res, 404, { error: 'Not found' });}
    const etag = staticEtag(st);
    const cached = STATIC_CACHE.get(rel);
    if (cached && cached.etag === etag) {return respondStatic(req, res, cached);}
    fs.readFile(full, (readErr, data) => {
      if (readErr) {return sendJson(res, 500, { error: '读取静态文件失败' });}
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
