// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.BODY_LIMIT = void 0;
exports.readJson = readJson;
const util = require('./util');
const { badRequest, httpError } = util;
exports.BODY_LIMIT = 2 * 1024 * 1024;
// 按原始字节计数，不依赖 Content-Type 或客户端声明的长度。
function readJson(req, limit) {
  const maxBytes = Number(limit) > 0 ? Number(limit) : exports.BODY_LIMIT;
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let done = false;
    req.on('data', (chunk) => {
      if (done) {return;}
      size += chunk.length;
      if (size > maxBytes) {
        done = true;
        reject(httpError(413, '请求体过大', 'BODY_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) {return;}
      done = true;
      if (!chunks.length) {return resolve({});}
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text.trim()) {return resolve({});}
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(badRequest('请求体必须是 JSON 对象', 'BAD_BODY'));
        }
        resolve(parsed);
      } catch {
        reject(badRequest('请求体不是有效的 JSON', 'BAD_BODY'));
      }
    });
    req.on('error', (e) => {
      if (!done) {
        done = true;
        reject(e);
      }
    });
  });
}
