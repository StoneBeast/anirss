import dns = require('dns');
import net = require('net');
import util = require('./util');
import { normalizeIp, parseCidrEntry, ipMatchesParsed } from './ip';

const { httpError, ALLOW_CUSTOM_BASES } = util;

interface OutboundOptions {
  allowLocal?: boolean;
  viaProxy?: boolean;
  validateUrl?: (url: URL) => boolean | void | Promise<boolean | void>;
  dnsLookup?: (host: string) => Promise<readonly dns.LookupAddress[]>;
}

type LookupCallback = Parameters<net.LookupFunction>[2];
interface PinnedLookup {
  (hostname: string, callback: LookupCallback): void;
  (hostname: string, options: dns.LookupOptions, callback: LookupCallback): void;
}

// 非公网单播地址段（IPv4 + IPv6）：回环、私网、链路本地、CGNAT、文档、保留、组播、Fake-IP 等
const NON_PUBLIC_CIDRS = [
  // IPv4
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.0.0.0/24',
  '192.0.2.0/24',
  '192.88.99.0/24',
  '192.168.0.0/16',
  '198.18.0.0/15',
  '198.51.100.0/24',
  '203.0.113.0/24',
  '224.0.0.0/4',
  '240.0.0.0/4',
  // IPv6
  '::/128',
  '::1/128',
  '::ffff:0:0/96',
  '64:ff9b::/96',
  '64:ff9b:1::/48',
  '100::/64',
  '2001::/32',
  '2001:2::/48',
  '2001:10::/28',
  '2001:20::/28',
  '2001:db8::/32',
  '2002::/16',
  'fc00::/7',
  'fe80::/10',
  'fec0::/10',
  'ff00::/8',
].map((c) => parseCidrEntry(c)).filter((entry) => entry !== null);

const INTERNAL_HOST_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.home.arpa',
];

function allowLocalFetch(opts?: OutboundOptions) {
  if (opts && opts.allowLocal !== undefined) return !!opts.allowLocal;
  return ALLOW_CUSTOM_BASES || process.env.ANIRSS_DEV_ALLOW_LOCAL_FETCH === '1';
}

function isPublicUnicastIp(rawIp: unknown) {
  const ip = normalizeIp(rawIp);
  const ver = net.isIP(ip);
  if (ver !== 4 && ver !== 6) return false;
  return !ipMatchesParsed(ip, NON_PUBLIC_CIDRS);
}

function normalizeHostname(raw: unknown) {
  let host = String(raw || '').trim().toLowerCase();
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1);
  return host.replace(/\.+$/, '');
}

function isDisallowedHostname(rawHost: unknown) {
  const host = normalizeHostname(rawHost);
  if (!host) return true;
  if (host === 'localhost' || host === 'ip6-localhost' || host === 'ip6-loopback') return true;
  if (INTERNAL_HOST_SUFFIXES.some((s) => host.endsWith(s))) return true;
  const ip = normalizeIp(host);
  if (net.isIP(ip)) {
    return !isPublicUnicastIp(ip);
  }
  // 无点号的单标签主机名（如容器名 qbittorrent、nas）视为内网主机
  if (!host.includes('.')) return true;
  return false;
}

/**
 * 校验公网出站 URL：
 * - 首跳和每次重定向都会执行；
 * - 直连模式：校验协议/端口/主机名，本机 DNS 解析并校验全部返回 IP 均为公网单播，返回固定 lookup；
 * - 经管理员配置的代理模式：校验协议/端口/字面主机名（拒绝字面非公网 IP 与内部域名），域名交由代理代解析。
 */
async function validateOutboundTarget(urlObj: URL | string, opts?: OutboundOptions) {
  const options = opts || {};
  const u = urlObj instanceof URL ? urlObj : new URL(String(urlObj));
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw httpError(400, '仅支持 http / https 地址', 'BAD_URL');
  }
  const port = u.port ? Number(u.port) : (u.protocol === 'https:' ? 443 : 80);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw httpError(400, '目标端口无效', 'BAD_URL');
  }

  if (typeof options.validateUrl === 'function') {
    const ok = await options.validateUrl(u);
    if (ok === false) {
      throw httpError(403, `目标地址不在允许范围：${u.hostname}`, 'OUTBOUND_DENIED');
    }
  }

  if (allowLocalFetch(options)) {
    return { lookup: null, addresses: null };
  }

  const host = normalizeHostname(u.hostname);
  if (isDisallowedHostname(host)) {
    throw httpError(403, `禁止公网抓取访问内网或受限主机：${host}`, 'OUTBOUND_PRIVATE_DENIED');
  }

  // 经管理员配置的代理时：已完成协议/端口/字面主机名校验，域名解析交由用户代理处理
  if (options.viaProxy) {
    return { lookup: null, addresses: null };
  }

  const literalIp = normalizeIp(host);
  if (net.isIP(literalIp)) {
    if (!isPublicUnicastIp(literalIp)) {
      throw httpError(403, `禁止公网抓取访问非公网地址：${literalIp}`, 'OUTBOUND_PRIVATE_DENIED');
    }
    const family = net.isIP(literalIp);
    const lookup: PinnedLookup = (_hostname: string, options: dns.LookupOptions | LookupCallback, callback?: LookupCallback) => {
      const done = typeof options === 'function' ? options : callback!;
      if (options && typeof options === 'object' && options.all) {
        return done(null, [{ address: literalIp, family }]);
      }
      return done(null, literalIp, family);
    };
    return { lookup, addresses: [{ address: literalIp, family }] };
  }

  const resolveFn = options.dnsLookup || ((h) => dns.promises.lookup(h, { all: true, verbatim: true }));
  let records: readonly dns.LookupAddress[];
  try {
    records = await resolveFn(host);
  } catch (e) {
    const err = httpError(502, `无法解析域名：${host}`, 'NETWORK');
    err.cause = e;
    throw err;
  }
  if (!Array.isArray(records) || !records.length) {
    throw httpError(502, `无法解析域名：${host}`, 'NETWORK');
  }

  const verified: dns.LookupAddress[] = [];
  for (const rec of records) {
    const addr = normalizeIp(rec && rec.address);
    const family = net.isIP(addr);
    if (!family || !isPublicUnicastIp(addr)) {
      throw httpError(403, `目标域名解析到非公网地址，已拒绝连接：${host}`, 'OUTBOUND_PRIVATE_DENIED');
    }
    verified.push({ address: addr, family });
  }

  const lookup: PinnedLookup = (_hostname: string, options: dns.LookupOptions | LookupCallback, callback?: LookupCallback) => {
    const done = typeof options === 'function' ? options : callback!;
    if (options && typeof options === 'object' && options.all) {
      return done(null, verified.map((v) => ({ address: v.address, family: v.family })));
    }
    return done(null, verified[0].address, verified[0].family);
  };
  return { lookup, addresses: verified };
}

export = {
  NON_PUBLIC_CIDRS,
  isPublicUnicastIp,
  isDisallowedHostname,
  validateOutboundTarget,
  allowLocalFetch,
};
