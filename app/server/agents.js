// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.agentFor = agentFor;
exports.destroyAll = destroyAll;
const http = require('http');
const https = require('https');
/**
 * 出站 HTTP/HTTPS 的 keep-alive 连接池。
 *
 * qBittorrent 的 API 与 RSS/封面抓取都是高频短请求，每次新建 TCP（可能还有 TLS）
 * 握手会明显放大延迟。连接池按协议、证书策略及是否为公网抓取分开。
 * 公网连接的复用还要求 DNS 校验通过的地址集合一致。
 */
const POOL = new Map();
function agentFor(protocol, rejectUnauthorized, publicOutbound = false) {
  const secure = protocol === 'https:';
  const transport = secure ? `https|${rejectUnauthorized === false ? 0 : 1}` : 'http';
  const key = `${transport}|${publicOutbound ? 'public' : 'default'}`;
  let agent = POOL.get(key);
  if (!agent) {
    const opts = {
      keepAlive: true,
      keepAliveMsecs: 15000,
      maxSockets: 8,
      maxFreeSockets: 4,
      timeout: 65000,
    };
    agent = secure ? new https.Agent({ ...opts, rejectUnauthorized: rejectUnauthorized !== false }) : new http.Agent(opts);
    if (publicOutbound) {
      const getName = agent.getName.bind(agent);
      agent.getName = (request = {}) => `${getName(request)}|${request.validatedAddressKey}`;
    }
    POOL.set(key, agent);
  }
  return agent;
}
/** 关闭空闲连接（进程退出时调用；正常服务期间不需要） */
function destroyAll() {
  for (const agent of POOL.values()) {
    try {
      agent.destroy();
    } catch { /* ignore */ }
  }
  POOL.clear();
}
