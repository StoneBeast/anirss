import http = require('http');
import https = require('https');
import zlib = require('zlib');
import util = require('./util');
import proxyModule = require('./proxy');
import outboundModule = require('./outbound');
import { agentFor } from './agents';

const { UA, httpError, looksLikeHtml, formatBytes } = util;
const { getProxy, isProxyEnabled, isNoProxy, prepareProxyRequest, proxyError } = proxyModule;
const { validateOutboundTarget } = outboundModule;

type OutboundOptions = NonNullable<Parameters<typeof validateOutboundTarget>[1]>;

export interface FetchOptions extends Omit<OutboundOptions, 'viaProxy'> {
  timeout?: number;
  deadline?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
  accept?: string;
  headers?: Record<string, string>;
  rejectUnauthorized?: boolean;
  proxy?: ReturnType<typeof getProxy> | null;
}

export interface FetchResult {
  buffer: Buffer;
  headers: http.IncomingHttpHeaders;
  status: number;
  url: string;
  contentType: string;
}

const MAX_REDIRECTS = 5;

function safeHost(rawUrl: string | URL) {
  try {
    return new URL(rawUrl).host;
  } catch {
    return String(rawUrl || '');
  }
}

function isDecompressLimitError(err: unknown) {
  if (!err || typeof err !== 'object' || !('code' in err)) return false;
  return err.code === 'ERR_BUFFER_TOO_LARGE' ||
    (err.code === 'Z_BUF_ERROR' && 'message' in err && /maxOutputLength/i.test(String(err.message)));
}

export function decompress(buf: Buffer, encoding?: string, maxBytes = 0) {
  const enc = String(encoding || '').toLowerCase().trim();
  if (!enc || enc === 'identity') return buf;
  const zlibOpts = maxBytes > 0 ? { maxOutputLength: maxBytes } : {};
  try {
    if (enc.includes('br')) return zlib.brotliDecompressSync(buf, zlibOpts);
    if (enc.includes('gzip')) return zlib.gunzipSync(buf, zlibOpts);
    if (enc.includes('deflate')) {
      try {
        return zlib.inflateSync(buf, zlibOpts);
      } catch (e) {
        // 解压超限错误必须立即终止，禁止触发 inflateRawSync 回退
        if (isDecompressLimitError(e)) throw e;
        return zlib.inflateRawSync(buf, zlibOpts);
      }
    }
  } catch (e) {
    if (isDecompressLimitError(e)) {
      throw httpError(413, `解压后内容超过上限 ${formatBytes(maxBytes)}`, 'TOO_LARGE');
    }
    throw httpError(502, `响应解压失败：${e instanceof Error ? e.message : String(e)}`, 'DECOMPRESS_FAILED');
  }
  return buf;
}

/**
 * 抓取一个 URL（GET），跟随重定向、自动解压、限制大小。
 * `timeout` 只约束连接空闲（站点慢速回传时可以远超它），
 * `deadline` 是总时限，涵盖解析、代理握手、重定向及响应。未传入时使用所有跳的超时预算。
 */
export function fetchBuffer(inputUrl: string | URL, opts?: FetchOptions): Promise<FetchResult> {
  const options = opts || {};
  const timeout = options.timeout || 20000;
  const maxBytes = options.maxBytes || 10 * 1024 * 1024;
  const maxRedirects = options.maxRedirects == null ? MAX_REDIRECTS : options.maxRedirects;
  const deadline = options.deadline !== undefined && options.deadline > 0 ? options.deadline : timeout * (maxRedirects + 1);
  const requestHeaders = {
    'User-Agent': options.userAgent || UA,
    'Accept': options.accept || '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.6',
    'Accept-Encoding': 'gzip, deflate, br',
    'Cache-Control': 'no-cache',
    ...(options.headers || {}),
  };

  return new Promise((resolve, reject) => {
    let settled = false;
    const controller = new AbortController();
    const expiresAt = performance.now() + deadline;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadlineTimer);
      controller.abort(err);
      reject(err);
    };
    const done = (value: FetchResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(deadlineTimer);
      resolve(value);
    };

    const expire = () => {
      const seconds = Math.max(1, Math.round(deadline / 1000));
      fail(httpError(504, `请求超时（总时长 ${seconds} 秒）：${safeHost(inputUrl)}`, 'TIMEOUT'));
    };
    const deadlineTimer = setTimeout(expire, deadline);
    deadlineTimer.unref();
    const stopped = () => {
      if (!settled && performance.now() >= expiresAt) expire();
      return settled;
    };

    const go = async (target: string | URL, redirectsLeft: number) => {
      if (stopped()) return;
      let u;
      try {
        u = new URL(target);
      } catch {
        return fail(httpError(400, `无效的地址：${target}`, 'BAD_URL'));
      }
      if (u.protocol !== 'http:' && u.protocol !== 'https:') {
        return fail(httpError(400, '仅支持 http / https 地址', 'BAD_URL'));
      }

      const proxy = options.proxy ?? getProxy();
      const viaProxy = isProxyEnabled(proxy) && !isNoProxy(proxy, u.hostname);

      // 首跳及每次重定向在建连前执行出站目标策略校验（直连验证 DNS 解析 IP，经代理验证字面主机名）
      let outbound: Awaited<ReturnType<typeof validateOutboundTarget>>;
      try {
        outbound = await validateOutboundTarget(u, {
          viaProxy,
          allowLocal: options.allowLocal,
          validateUrl: options.validateUrl,
          dnsLookup: options.dnsLookup,
        });
      } catch (e) {
        return fail(e);
      }

      if (stopped()) return;
      let plan = null;
      if (viaProxy) {
        try {
          plan = await prepareProxyRequest(proxy, u, {
            timeout,
            signal: controller.signal,
            rejectUnauthorized: options.rejectUnauthorized !== false,
          });
        } catch (e) {
          return fail(proxyError(e));
        }
      }

      if (stopped()) {
        plan?.agent?.tunnelSocket?.destroy();
        return;
      }
      const mod = plan ? plan.mod : (u.protocol === 'https:' ? https : http);
      const reqOptions: https.RequestOptions & { validatedAddressKey?: string } = {
        method: 'GET',
        headers: plan && plan.headers ? { ...requestHeaders, ...plan.headers } : requestHeaders,
        timeout,
        signal: controller.signal,
        rejectUnauthorized: options.rejectUnauthorized !== false,
      };
      const publicOutbound = !plan && !!outbound.lookup;
      if (publicOutbound && outbound.lookup) {
        reqOptions.lookup = outbound.lookup;
        reqOptions.validatedAddressKey = [...new Set(outbound.addresses.map(({ address }) => address))].sort().join(',');
      }
      if (plan && plan.agent !== undefined) reqOptions.agent = plan.agent;
      else if (!plan) reqOptions.agent = agentFor(u.protocol, options.rejectUnauthorized !== false, publicOutbound);
      const onResponse = (res: http.IncomingMessage) => {
        if (stopped()) { res.destroy(); return; }
        const status = res.statusCode || 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            return fail(httpError(502, '重定向次数过多', 'TOO_MANY_REDIRECTS'));
          }
          let next;
          try {
            next = new URL(res.headers.location, u).href;
          } catch {
            return fail(httpError(502, '重定向地址无效', 'BAD_REDIRECT'));
          }
          go(next, redirectsLeft - 1).catch(fail);
          return;
        }

        if (status < 200 || status >= 300) {
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size <= 16 * 1024) chunks.push(chunk);
          });
          res.on('end', () => {
            const excerpt = Buffer.concat(chunks).toString('utf8')
              .replace(/[\u0000-\u001f\u007f\ufffd]+/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 160);
            fail(httpError(
              502,
              `请求失败（HTTP ${status}）${u.host}${excerpt ? `：${excerpt}` : ''}`,
              'HTTP_STATUS',
            ));
          });
          res.on('error', fail);
          return;
        }

        const declared = Number(res.headers['content-length'] || 0);
        if (declared && declared > maxBytes) {
          res.resume();
          return fail(httpError(413, `内容过大（${formatBytes(declared)}），上限 ${formatBytes(maxBytes)}`, 'TOO_LARGE'));
        }

        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            req.destroy();
            return fail(httpError(413, `内容过大，超过上限 ${formatBytes(maxBytes)}`, 'TOO_LARGE'));
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          if (stopped()) return;
          try {
            const raw = Buffer.concat(chunks);
            const body = decompress(raw, res.headers['content-encoding'], maxBytes);
            done({
              buffer: body,
              headers: res.headers,
              status,
              url: u.href,
              contentType: String(res.headers['content-type'] || ''),
            });
          } catch (e) {
            fail(e);
          }
        });
        res.on('error', fail);
      };
      const destination = plan ? plan.target : u;
      const req = destination instanceof URL
        ? mod.request(destination, reqOptions, onResponse)
        : mod.request(Object.assign({}, destination, reqOptions), onResponse);

      req.on('timeout', () => {
        req.destroy();
        fail(httpError(504, `请求超时（${Math.round(timeout / 1000)} 秒）：${u.host}`, 'TIMEOUT'));
      });
      req.on('error', (e: NodeJS.ErrnoException & { status?: number }) => {
        if (e && e.status) return fail(e);
        const code = e && e.code ? e.code : '';
        let msg;
        if (code === 'ENOTFOUND') msg = `无法解析域名：${u.hostname}`;
        else if (code === 'ECONNREFUSED') msg = `连接被拒绝：${u.host}`;
        else if (code === 'ECONNRESET') msg = `连接被重置：${u.host}`;
        else if (code === 'CERT_HAS_EXPIRED' || code === 'DEPTH_ZERO_SELF_SIGNED_CERT' || code === 'UNABLE_TO_VERIFY_LEAF_SIGNATURE') {
          msg = `TLS 证书校验失败：${code}（可在设置中启用「忽略证书校验」）`;
        } else msg = `网络错误${code ? `（${code}）` : ''}：${e.message}`;
        fail(httpError(502, msg, 'NETWORK'));
      });
      req.end();
    };

    go(inputUrl, maxRedirects).catch(fail);
  });
}

export function isHtmlResponse(res?: Pick<FetchResult, 'buffer' | 'contentType'> | null) {
  if (!res) return false;
  const ct = String(res.contentType || '').toLowerCase();
  if (ct.includes('text/html')) return true;
  return looksLikeHtml(res.buffer);
}
