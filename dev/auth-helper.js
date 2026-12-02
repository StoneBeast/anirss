'use strict';

/**
 * 供 dev/*.js 测试脚本共用的鉴权会话客户端：
 * 维护 Cookie 罐 + X-CSRF-Token，支持首次初始化、登录、免密进入、退出与带 Cookie 的请求。
 */

function extractSetCookies(headers) {
  if (!headers) return [];
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const single = headers.get ? headers.get('set-cookie') : headers['set-cookie'];
  if (!single) return [];
  return Array.isArray(single) ? single : [single];
}

class AuthClient {
  constructor(baseUrl) {
    this.baseUrl = String(baseUrl || '').replace(/\/+$/, '');
    this.cookies = new Map();
    this.csrfToken = '';
  }

  _absorbCookies(res) {
    for (const raw of extractSetCookies(res.headers)) {
      const parts = String(raw).split(';').map((s) => s.trim());
      const first = parts[0] || '';
      const eq = first.indexOf('=');
      if (eq <= 0) continue;
      const name = first.slice(0, eq).trim();
      const val = first.slice(eq + 1).trim();
      const maxAge = parts.find((p) => /^max-age=/i.test(p));
      if (val === '' || (maxAge && Number(maxAge.split('=')[1]) <= 0)) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  cookieHeader() {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  }

  async raw(pathname, opts) {
    const o = opts || {};
    const method = (o.method || 'GET').toUpperCase();
    const headers = Object.assign({}, o.headers || {});
    if (o.body !== undefined && typeof o.body !== 'string' && !Buffer.isBuffer(o.body)) {
      headers['Content-Type'] = headers['Content-Type'] || 'application/json';
    }
    const ck = this.cookieHeader();
    if (ck && o.skipCookie !== true) headers.Cookie = ck;
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method) && this.csrfToken && o.skipCsrf !== true) {
      headers['X-CSRF-Token'] = headers['X-CSRF-Token'] || this.csrfToken;
    }
    const body = o.body === undefined
      ? undefined
      : (typeof o.body === 'string' || Buffer.isBuffer(o.body) ? o.body : JSON.stringify(o.body));
    const res = await fetch(`${this.baseUrl}${pathname}`, {
      method,
      headers,
      body,
      redirect: o.redirect || 'manual',
    });
    this._absorbCookies(res);
    return res;
  }

  async json(pathname, opts) {
    const res = await this.raw(pathname, opts);
    const text = await res.text();
    let body = {};
    if (text) {
      try { body = JSON.parse(text); } catch { body = { raw: text }; }
    }
    if (body && body.csrfToken) this.csrfToken = body.csrfToken;
    return { status: res.status, headers: res.headers, body };
  }

  async status() {
    return this.json('/api/auth/status');
  }

  async ensureAuthenticated({ username = 'admin', password = 'password123', remember = true } = {}) {
    const st = await this.status();
    if (st.status !== 200) throw new Error(`auth/status failed: HTTP ${st.status}`);
    if (st.body.authenticated) return st.body;
    if (!st.body.initialized) {
      const setupRes = await this.json('/api/auth/setup', {
        method: 'POST',
        body: { username, password, remember },
      });
      if (setupRes.status !== 201) {
        throw new Error(`auth/setup failed: HTTP ${setupRes.status} ${JSON.stringify(setupRes.body)}`);
      }
      return setupRes.body;
    }
    const loginRes = await this.json('/api/auth/login', {
      method: 'POST',
      body: { username, password, remember },
    });
    if (loginRes.status !== 200) {
      throw new Error(`auth/login failed: HTTP ${loginRes.status} ${JSON.stringify(loginRes.body)}`);
    }
    return loginRes.body;
  }
}

module.exports = { AuthClient, extractSetCookies };
