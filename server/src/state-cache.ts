import { gzipSync } from 'node:zlib';

interface StateSource {
  stateEtag(): string;
  state(): unknown;
}

// 每个 Engine 只保留最近一版快照，普通响应和 gzip 响应共享同一次状态构建。
export function createStateCache(source: StateSource) {
  let cached: { etag: string; json: Buffer; gzip: Buffer } | undefined;
  return (ifNoneMatch: string | undefined, gzip: boolean) => {
    const etag = source.stateEtag();
    if (ifNoneMatch === etag) return { etag, body: null };

    if (cached?.etag !== etag) {
      const json = Buffer.from(JSON.stringify(source.state()), 'utf8');
      cached = { etag, json, gzip: gzipSync(json, { level: 6 }) };
    }
    return { etag, body: gzip ? cached.gzip : cached.json };
  };
}
