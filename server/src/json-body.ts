import type { Readable } from 'node:stream';
import util = require('./util');

const { badRequest, httpError } = util;
export const BODY_LIMIT = 2 * 1024 * 1024;

// 按原始字节计数，不依赖 Content-Type 或客户端声明的长度。
export function readJson(req: Readable, limit?: number): Promise<Record<string, unknown>> {
  const maxBytes = Number(limit) > 0 ? Number(limit) : BODY_LIMIT;
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    let done = false;
    req.on('data', (chunk: Buffer) => {
      if (done) return;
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
      if (done) return;
      done = true;
      if (!chunks.length) return resolve({});
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        if (!text.trim()) return resolve({});
        const parsed: unknown = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(badRequest('请求体必须是 JSON 对象', 'BAD_BODY'));
        }
        resolve(parsed as Record<string, unknown>);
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
