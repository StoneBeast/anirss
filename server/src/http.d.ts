// 仅声明 RSS 与番组元数据读取所用的现有 HTTP 接口。
export interface FetchOptions {
  timeout?: number;
  deadline?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
  rejectUnauthorized?: boolean;
  proxy?: unknown;
}

export function fetchBuffer(url: string, options?: FetchOptions): Promise<{
  buffer: Buffer;
  url: string;
  contentType: string;
}>;
