// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.createStateCache = createStateCache;
const node_zlib_1 = require('node:zlib');
// 每个 Engine 只保留最近一版快照，普通响应和 gzip 响应共享同一次状态构建。
function createStateCache(source) {
  let cached;
  return (ifNoneMatch, gzip) => {
    const etag = source.stateEtag();
    if (ifNoneMatch === etag) {return { etag, body: null };}
    if (cached?.etag !== etag) {
      const json = Buffer.from(JSON.stringify(source.state()), 'utf8');
      cached = { etag, json, gzip: (0, node_zlib_1.gzipSync)(json, { level: 6 }) };
    }
    return { etag, body: gzip ? cached.gzip : cached.json };
  };
}
