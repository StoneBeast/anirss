// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
const node_crypto_1 = require('node:crypto');
const proxy = require('./proxy');
const util = require('./util');
const { normalizeProxy, defaultProxy } = proxy;
const { normalizeBaseUrl } = util;
// 只在当前进程内比对测试草稿，不保存草稿密码或把指纹写入配置。
const qbTestKey = (0, node_crypto_1.randomBytes)(32);
function qbFingerprint(cfg) {
  return (0, node_crypto_1.createHmac)('sha256', qbTestKey)
    .update(JSON.stringify([cfg.baseUrl, cfg.username, cfg.password, !!cfg.skipTlsVerify]))
    .digest('hex');
}
function qbTargetKey(cfg) {
  const raw = String((cfg && cfg.baseUrl) || '').trim();
  const user = String((cfg && cfg.username) || '');
  if (!raw) {return `|${user}`;}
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
function sameQbTarget(a, b) {
  return qbTargetKey(a) === qbTargetKey(b);
}
function proxyTargetKey(cfg) {
  const p = normalizeProxy(cfg || {}, defaultProxy());
  const type = String(p.type || 'http').toLowerCase();
  const host = String(p.host || '').trim().toLowerCase();
  const port = Number(p.port) || 0;
  const user = String(p.username || '');
  return `${type}|${host}|${port}|${user}`;
}
function sameProxyTarget(a, b) {
  return proxyTargetKey(a) === proxyTargetKey(b);
}
module.exports = { qbFingerprint, qbTargetKey, sameQbTarget, proxyTargetKey, sameProxyTarget };
