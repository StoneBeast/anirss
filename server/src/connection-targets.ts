import { createHmac, randomBytes } from 'node:crypto';
import proxy = require('./proxy');
import util = require('./util');

const { normalizeProxy, defaultProxy } = proxy;
const { normalizeBaseUrl } = util;

interface QbDraft {
  baseUrl: string;
  username: string;
  password: string;
  skipTlsVerify: boolean;
}

type QbTarget = Partial<Pick<QbDraft, 'baseUrl' | 'username'>> | null | undefined;
type ProxyTarget = Parameters<typeof normalizeProxy>[0];

// 只在当前进程内比对测试草稿，不保存草稿密码或把指纹写入配置。
const qbTestKey = randomBytes(32);
function qbFingerprint(cfg: QbDraft) {
  return createHmac('sha256', qbTestKey)
    .update(JSON.stringify([cfg.baseUrl, cfg.username, cfg.password, !!cfg.skipTlsVerify]))
    .digest('hex');
}

function qbTargetKey(cfg: QbTarget) {
  const raw = String((cfg && cfg.baseUrl) || '').trim();
  const user = String((cfg && cfg.username) || '');
  if (!raw) return `|${user}`;
  let u;
  try {
    u = new URL(normalizeBaseUrl(raw));
  } catch {
    return `${raw}|${user}`;
  }
  const proto = u.protocol.toLowerCase();
  const host = u.hostname.toLowerCase();
  const port = u.port || (proto === 'https:' ? '443' : '80');
  const basePath = (u.pathname || '/').replace(/\/+$/, '') || '/';
  return `${proto}//${host}:${port}${basePath}|${user}`;
}

function sameQbTarget(a: QbTarget, b: QbTarget) {
  return qbTargetKey(a) === qbTargetKey(b);
}

function proxyTargetKey(cfg: ProxyTarget) {
  const p = normalizeProxy(cfg || {}, defaultProxy());
  const type = String(p.type || 'http').toLowerCase();
  const host = String(p.host || '').trim().toLowerCase();
  const port = Number(p.port) || 0;
  const user = String(p.username || '');
  return `${type}|${host}|${port}|${user}`;
}

function sameProxyTarget(a: ProxyTarget, b: ProxyTarget) {
  return proxyTargetKey(a) === proxyTargetKey(b);
}

export = { qbFingerprint, qbTargetKey, sameQbTarget, proxyTargetKey, sameProxyTarget };
