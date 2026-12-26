import crypto = require('crypto');
import fs = require('fs');
import net = require('net');
import path = require('path');
import type { IncomingHttpHeaders } from 'node:http';
import util = require('./util');
import { AtomicFile } from './atomic-file';
import { normalizeIp, parseIpList, ipMatchesParsed, type CidrEntry } from './ip';
import type { Store } from './store';
import type { AuthConfig } from './store-model';

const { httpError, badRequest, nowMs } = util;

interface RequestLike {
  headers: IncomingHttpHeaders;
  socket?: { remoteAddress?: string; encrypted?: boolean };
}
interface GatewayOptions { isSocketGateway?: boolean; gatewayPrefix?: string }
type Context = ReturnType<typeof resolveRequestContext>;
type CookieContext = Pick<Context, 'cookiePath' | 'secure'>;
type Client = Pick<Context, 'clientIp'> & Partial<Context>;
interface CookieOptions {
  path?: string;
  maxAge?: number;
  httpOnly?: boolean;
  sameSite?: string;
  secure?: boolean;
}
interface RateEntry {
  failures: number[];
  lockedUntil: number;
  lastLogAt: number;
  suppressedLogs: number;
}
interface RateOptions {
  windowMs?: number;
  maxEntries?: number;
  globalWindowMs?: number;
  globalLimit?: number;
}
interface ManagerOptions {
  sessionsFile?: string;
  logger?: (level: 'info' | 'warn' | 'error', message: string) => void;
  limiter?: AuthRateLimiter;
  hashLimiter?: HashLimiter;
  envTrustedProxies?: string | string[];
  externalOrigin?: string;
}
interface SessionOptions {
  type?: 'password' | 'bypass';
  remember?: boolean;
  clientIp?: string;
  grantRecoveryCode?: boolean;
}
interface Session {
  idHash: string;
  csrfToken: string;
  type: 'password' | 'bypass';
  remember: boolean;
  sessionVersion: number;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
  idleMs: number;
  ip: string;
  _lastPersistedTouch: number;
  // 仅当前进程有效，禁止序列化到会话文件。
  recoveryCodeGrantUntil?: number;
}
type RuleCache = { source: string[]; entries: CidrEntry[] };
type Input = Record<string, unknown>;
type RateError = ReturnType<typeof httpError> & { retryAfter?: number };

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const SCRYPT_MAXMEM = 64 * 1024 * 1024;

const MIN_PASSWORD_LEN = 8;
const MAX_PASSWORD_LEN = 256;
const MAX_USERNAME_LEN = 64;

const REMEMBER_TTL_MS = 30 * 24 * 3600 * 1000;
const REMEMBER_IDLE_MS = 7 * 24 * 3600 * 1000;
const SHORT_TTL_MS = 24 * 3600 * 1000;
const SHORT_IDLE_MS = 24 * 3600 * 1000;
const MAX_SESSIONS = 64;
const TOUCH_PERSIST_INTERVAL_MS = 60 * 1000;
const RECOVERY_CODE_GRANT_MS = 5 * 60 * 1000;

const PRE_CSRF_TTL_MS = 12 * 3600 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_ENTRIES = 2048;
const GLOBAL_RATE_WINDOW_MS = 60 * 1000;
const GLOBAL_RATE_LIMIT = 60;
const MAX_HASH_CONCURRENT = 2;
const MAX_HASH_QUEUE = 8;

const COOKIE_SESSION = 'anirss_sid';
const COOKIE_PRE_CSRF = 'anirss_csrf';
const COOKIE_BYPASS_PAUSED = 'anirss_bypass_paused';

function defaultAuthConfig(): AuthConfig {
  return {
    initialized: false,
    username: 'admin',
    passwordHash: '',
    recoveryCodeHash: '',
    recoveryCodeMask: '',
    recoveryCodePrompt: false,
    sessionVersion: 1,
    updatedAt: 0,
    bypass: {
      enabled: false,
      allowlist: [],
    },
    trustedProxies: [],
  };
}

// ---------- 审计来源与 Cookie ----------

function maskIpForLog(rawIp: unknown) {
  const ip = normalizeIp(rawIp);
  if (!ip) return '-';
  if (ip === 'unix') return 'unix-gateway';
  if (net.isIP(ip) === 4) {
    const parts = ip.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.*`;
  }
  if (net.isIP(ip) === 6) {
    const parts = ip.split(':');
    return `${parts.slice(0, 3).join(':')}:*`;
  }
  return ip.slice(0, 32);
}

// ---------- Cookie 与 Header 解析 ----------

function parseCookies(header?: string) {
  const out: Record<string, string> = {};
  const str = String(header || '');
  if (!str) return out;
  for (const part of str.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function formatCookie(name: string, value: unknown, opts?: CookieOptions) {
  const o = opts || {};
  const parts = [`${name}=${encodeURIComponent(String(value == null ? '' : value))}`];
  parts.push(`Path=${o.path || '/'}`);
  if (o.maxAge !== undefined) parts.push(`Max-Age=${Math.max(0, Math.floor(o.maxAge))}`);
  if (o.httpOnly !== false) parts.push('HttpOnly');
  parts.push(`SameSite=${o.sameSite || 'Lax'}`);
  if (o.secure) parts.push('Secure');
  return parts.join('; ');
}

function normalizeCookiePath(prefix: unknown) {
  const raw = String(prefix || '').trim();
  if (!raw || raw === '/') return '/';
  const clean = raw.replace(/\/+$/, '');
  if (!/^\/[a-zA-Z0-9._~/-]*$/.test(clean) || clean.includes('..')) return '/';
  return `${clean}/`;
}

function safeEqualText(a: unknown, b: unknown) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function sha256Hex(text: unknown) {
  return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
}

// ---------- 密码校验与异步 scrypt 队列 ----------

function validateUsername(input: unknown) {
  const s = String(input == null ? '' : input).trim();
  if (!s) throw badRequest('请填写管理员用户名', 'EMPTY_USERNAME');
  if (s.length > MAX_USERNAME_LEN) throw badRequest(`用户名不能超过 ${MAX_USERNAME_LEN} 个字符`, 'USERNAME_TOO_LONG');
  if (/[\u0000-\u001f\u007f]/.test(s)) throw badRequest('用户名包含非法字符', 'BAD_USERNAME');
  return s;
}

function validatePassword(input: unknown, label?: string) {
  const name = label || '密码';
  const s = typeof input === 'string' ? input : '';
  if (s.length < MIN_PASSWORD_LEN) {
    throw badRequest(`${name}至少需要 ${MIN_PASSWORD_LEN} 个字符`, 'PASSWORD_TOO_SHORT');
  }
  if (s.length > MAX_PASSWORD_LEN) {
    throw badRequest(`${name}不能超过 ${MAX_PASSWORD_LEN} 个字符`, 'PASSWORD_TOO_LONG');
  }
  return s;
}

function parsePasswordHash(encoded: unknown) {
  const s = String(encoded || '');
  const parts = s.split(':');
  if (parts.length !== 7 || parts[0] !== 'scrypt' || parts[1] !== 'v1') return null;
  const N = Number(parts[2]);
  const r = Number(parts[3]);
  const p = Number(parts[4]);
  if (!Number.isInteger(N) || N < 1024 || N > 1048576 || (N & (N - 1)) !== 0) return null;
  if (!Number.isInteger(r) || r < 1 || r > 64) return null;
  if (!Number.isInteger(p) || p < 1 || p > 16) return null;
  let salt;
  let hash;
  try {
    salt = Buffer.from(parts[5], 'base64');
    hash = Buffer.from(parts[6], 'base64');
  } catch {
    return null;
  }
  if (salt.length < 16 || hash.length < 32) return null;
  return { N, r, p, salt, hash };
}

class HashLimiter {
  readonly maxConcurrent: number;
  readonly maxQueue: number;
  active: number;
  queue: Array<() => void>;

  constructor(maxConcurrent = MAX_HASH_CONCURRENT, maxQueue = MAX_HASH_QUEUE) {
    this.maxConcurrent = maxConcurrent;
    this.maxQueue = maxQueue;
    this.active = 0;
    this.queue = [];
  }

  run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent && this.queue.length >= this.maxQueue) {
      return Promise.reject(httpError(429, '鉴权请求过多，请稍后重试', 'AUTH_BUSY'));
    }
    return new Promise((resolve, reject) => {
      const task = () => {
        this.active++;
        Promise.resolve()
          .then(fn)
          .then(resolve, reject)
          .finally(() => {
            this.active--;
            const next = this.queue.shift();
            if (next) next();
          });
      };
      if (this.active < this.maxConcurrent) task();
      else this.queue.push(task);
    });
  }
}

const defaultHashLimiter = new HashLimiter();

function scryptAsync(password: string, salt: Buffer, keylen: number, options: crypto.ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, options, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

async function hashPassword(password: unknown, limiter = defaultHashLimiter) {
  const valid = validatePassword(password);
  const salt = crypto.randomBytes(16);
  const derived = await limiter.run(() => scryptAsync(valid, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM,
  }));
  return `scrypt:v1:${SCRYPT_N}:${SCRYPT_R}:${SCRYPT_P}:${salt.toString('base64')}:${derived.toString('base64')}`;
}

async function verifyPassword(password: unknown, encoded: unknown, limiter = defaultHashLimiter) {
  const parsed = parsePasswordHash(encoded);
  if (!parsed) return false;
  const input = typeof password === 'string' ? password : '';
  if (!input || input.length > MAX_PASSWORD_LEN) return false;
  const derived = await limiter.run(() => scryptAsync(input, parsed.salt, parsed.hash.length, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
    maxmem: Math.max(SCRYPT_MAXMEM, 128 * parsed.N * parsed.r * 2),
  }));
  if (derived.length !== parsed.hash.length) return false;
  return crypto.timingSafeEqual(derived, parsed.hash);
}

// ---------- 限流器（单来源滑动窗口 + 递进冷却 + 全局限速） ----------

function cooldownForFailures(count: number) {
  if (count >= 11) return 10 * 60 * 1000;
  if (count >= 8) return 2 * 60 * 1000;
  if (count >= 5) return 30 * 1000;
  return 0;
}

class AuthRateLimiter {
  readonly windowMs: number;
  readonly maxEntries: number;
  readonly globalWindowMs: number;
  readonly globalLimit: number;
  entries: Map<string, RateEntry>;
  globalHits: number[];

  constructor(opts?: RateOptions) {
    const o = opts || {};
    this.windowMs = o.windowMs || RATE_WINDOW_MS;
    this.maxEntries = o.maxEntries || RATE_MAX_ENTRIES;
    this.globalWindowMs = o.globalWindowMs || GLOBAL_RATE_WINDOW_MS;
    this.globalLimit = o.globalLimit || GLOBAL_RATE_LIMIT;
    this.entries = new Map();
    this.globalHits = [];
  }

  _pruneGlobal(now: number) {
    const cutoff = now - this.globalWindowMs;
    while (this.globalHits.length && this.globalHits[0] < cutoff) {
      this.globalHits.shift();
    }
  }

  _getEntry(key: string, now: number) {
    const entry = this.entries.get(key);
    if (!entry) return null;
    entry.failures = entry.failures.filter((t) => now - t < this.windowMs);
    if (!entry.failures.length && entry.lockedUntil <= now) {
      this.entries.delete(key);
      return null;
    }
    // 刷新 LRU 位置
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry;
  }

  check(key: string, now = nowMs()) {
    const entry = this._getEntry(key, now);
    if (entry && entry.lockedUntil > now) {
      const retryAfter = Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000));
      return { allowed: false, retryAfter, scope: 'ip', failures: entry.failures.length };
    }

    this._pruneGlobal(now);
    if (this.globalHits.length >= this.globalLimit) {
      const oldest = this.globalHits[0];
      const retryAfter = Math.max(1, Math.ceil((oldest + this.globalWindowMs - now) / 1000));
      return { allowed: false, retryAfter, scope: 'global' };
    }
    this.globalHits.push(now);
    return { allowed: true, retryAfter: 0 };
  }

  recordFailure(key: string, now = nowMs()) {
    let entry = this._getEntry(key, now);
    if (!entry) {
      while (this.entries.size >= this.maxEntries) {
        const oldestKey = this.entries.keys().next().value;
        this.entries.delete(oldestKey!);
      }
      entry = { failures: [], lockedUntil: 0, lastLogAt: 0, suppressedLogs: 0 };
      this.entries.set(key, entry);
    }
    entry.failures.push(now);
    const cool = cooldownForFailures(entry.failures.length);
    if (cool > 0) {
      entry.lockedUntil = Math.max(entry.lockedUntil, now + cool);
    }
    const shouldLog = entry.failures.length === 1 || entry.failures.length % 5 === 0 || (cool > 0 && now - entry.lastLogAt >= 15000);
    const suppressed = shouldLog ? entry.suppressedLogs : 0;
    if (shouldLog) {
      entry.lastLogAt = now;
      entry.suppressedLogs = 0;
    } else {
      entry.suppressedLogs++;
    }
    return {
      failures: entry.failures.length,
      lockedUntil: entry.lockedUntil,
      retryAfter: entry.lockedUntil > now ? Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000)) : 0,
      shouldLog,
      suppressed,
    };
  }

  recordSuccess(key: string) {
    this.entries.delete(key);
  }
}

// ---------- 反代信任链与请求上下文 ----------

function resolveRequestContext(req: RequestLike, trustedProxiesParsed: readonly CidrEntry[], opts?: GatewayOptions) {
  const o = opts || {};
  const isSocketGateway = !!o.isSocketGateway;
  const gatewayPrefix = o.gatewayPrefix || '';
  const peerIp = isSocketGateway ? 'unix' : normalizeIp(req.socket && req.socket.remoteAddress);
  const trustedProxy = isSocketGateway || (!!peerIp && ipMatchesParsed(peerIp, trustedProxiesParsed));
  const socketEncrypted = !!(req.socket && req.socket.encrypted);

  let clientIp = trustedProxy ? '' : peerIp;
  let proto = socketEncrypted ? 'https' : 'http';
  let host = String(req.headers.host || '').trim();
  let prefix = gatewayPrefix || '/';

  if (trustedProxy) {
    const xff = String(req.headers['x-forwarded-for'] || '').trim();
    if (xff) {
      const chain = xff.split(',').map((part) => normalizeIp(part));
      // 从右向左剥离可信代理，只有可确认的客户端地址才能参与免密判断
      if (chain.every((ip) => net.isIP(ip))) {
        clientIp = chain.reverse().find((ip) => !ipMatchesParsed(ip, trustedProxiesParsed)) || '';
      }
    }
    const xfProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (xfProto === 'https' || xfProto === 'http') {
      proto = xfProto;
    }
    const xfHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    if (xfHost && !/[\s/\\@]/.test(xfHost)) {
      host = xfHost;
    }
    const xfPrefix = String(req.headers['x-forwarded-prefix'] || '').split(',')[0].trim();
    if (!gatewayPrefix && xfPrefix) {
      prefix = xfPrefix;
    }
  }

  const cookiePath = normalizeCookiePath(prefix);
  const secure = proto === 'https';

  return {
    peerIp,
    clientIp,
    trustedProxy,
    isSocketGateway,
    proto,
    host,
    secure,
    cookiePath,
  };
}

// ---------- Origin 与 CSRF 校验 ----------

function parseOriginUrl(raw: unknown) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.toLowerCase() === 'null') return { isNull: true };
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { invalid: true };
    return { protocol: u.protocol.slice(0, -1).toLowerCase(), host: u.host.toLowerCase(), origin: u.origin.toLowerCase() };
  } catch {
    return { invalid: true };
  }
}

function checkOriginPolicy(req: RequestLike, ctx: Pick<Context, 'host' | 'proto' | 'trustedProxy'>, opts?: { externalOrigin?: string }):
  { ok: true; tlsTerminatedSameHost: boolean } | { ok: false; code: string; message: string } {
  const o = opts || {};
  const externalOriginRaw = String(o.externalOrigin || '').trim();
  const sfs = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (sfs === 'cross-site') {
    return { ok: false, code: 'CROSS_SITE', message: '拒绝跨站写请求' };
  }
  const originHeader = req.headers.origin;
  if (originHeader === undefined) {
    return { ok: true, tlsTerminatedSameHost: false };
  }
  const parsed = parseOriginUrl(originHeader);
  if (!parsed || parsed.isNull || parsed.invalid) {
    return { ok: false, code: 'INVALID_ORIGIN', message: '请求来源（Origin）无效' };
  }

  // 优先比对部署方显式配置的外部来源
  if (externalOriginRaw) {
    const expected = parseOriginUrl(externalOriginRaw);
    if (expected && !expected.isNull && !expected.invalid && parsed.origin === expected.origin) {
      return { ok: true, tlsTerminatedSameHost: false };
    }
  }

  const expectedHost = String(ctx.host || '').toLowerCase();
  if (expectedHost && parsed.protocol === ctx.proto && parsed.host === expectedHost) {
    return { ok: true, tlsTerminatedSameHost: false };
  }

  // 零配置 TLS 终结反代兼容（仅用于本次写请求 CSRF，不影响 Cookie Secure）：
  // 外部 https://域名 -> 内部 http://域名，要求 Host 完全一致且调用方必须同时通过有效 X-CSRF-Token 校验
  const rawHost = String(req.headers.host || '').trim().toLowerCase();
  if (!ctx.trustedProxy && ctx.proto === 'http' && parsed.protocol === 'https' && rawHost && parsed.host === rawHost) {
    return { ok: true, tlsTerminatedSameHost: true };
  }

  return { ok: false, code: 'INVALID_ORIGIN', message: '拒绝异源写请求（Origin 与服务来源不匹配）' };
}

// ---------- AuthManager ----------

class AuthManager {
  readonly store: Pick<Store, 'data' | 'dir' | 'save'>;
  readonly sessionsFile: string;
  readonly logger: NonNullable<ManagerOptions['logger']>;
  readonly sessionWriter: AtomicFile;
  readonly limiter: AuthRateLimiter;
  readonly recoveryLimiter: AuthRateLimiter;
  readonly hashLimiter: HashLimiter;
  readonly envTrustedProxies: CidrEntry[];
  readonly externalOrigin: string;
  readonly preCsrfSecret: Buffer;
  setupPending: boolean;
  sessions: Map<string, Session>;
  _corruptError: string;
  trustedProxyRules?: RuleCache;
  bypassRules?: RuleCache;

  constructor(store: AuthManager['store'], opts?: ManagerOptions) {
    const o = opts || {};
    this.store = store;
    this.sessionsFile = o.sessionsFile || path.join(store.dir, 'sessions.json');
    this.logger = typeof o.logger === 'function' ? o.logger : () => {};
    if (o.sessionsFile) fs.mkdirSync(path.dirname(this.sessionsFile), { recursive: true });
    this.sessionWriter = new AtomicFile(this.sessionsFile, (err) => this.logger('error', `延迟写入会话失败：${(err as Error).message}`));
    this.limiter = o.limiter || new AuthRateLimiter();
    this.recoveryLimiter = new AuthRateLimiter();
    this.hashLimiter = o.hashLimiter || defaultHashLimiter;
    this.envTrustedProxies = parseIpList(o.envTrustedProxies !== undefined ? o.envTrustedProxies : (process.env.ANIRSS_TRUST_PROXIES || ''));
    this.externalOrigin = o.externalOrigin !== undefined ? String(o.externalOrigin) : String(process.env.ANIRSS_EXTERNAL_ORIGIN || '');
    this.preCsrfSecret = crypto.randomBytes(32);
    this.setupPending = false;
    this.sessions = new Map(); // idHash -> record
    this._corruptError = '';

    this._checkIntegrity();
    this._loadSessions();
  }

  get auth() {
    return this.store.data.auth;
  }

  _checkIntegrity() {
    const a = this.auth;
    if (!a || typeof a !== 'object') {
      this._corruptError = '鉴权配置缺失或已损坏';
      return;
    }
    if (a.initialized || a.passwordHash || fs.existsSync(this.sessionsFile)) {
      if (!parsePasswordHash(a.passwordHash)) {
        this._corruptError = '管理员鉴权状态已损坏，已拒绝降级为匿名访问，请运行离线重置命令恢复';
        return;
      }
      a.initialized = true;
    }
    this._corruptError = '';
  }

  isCorrupt() {
    return !!this._corruptError;
  }

  corruptMessage() {
    return this._corruptError;
  }

  isInitialized() {
    return !this.isCorrupt() && !!this.auth.initialized;
  }

  getTrustedProxiesParsed() {
    const rules = this.auth.trustedProxies;
    if (!this.trustedProxyRules || this.trustedProxyRules.source !== rules) {
      const combined = [...this.envTrustedProxies, ...parseIpList(rules)];
      this.trustedProxyRules = { source: rules, entries: [...new Map(combined.map((entry) => [entry.raw, entry])).values()] };
    }
    return this.trustedProxyRules.entries;
  }

  getBypassAllowlistParsed() {
    const rules = this.auth.bypass?.allowlist;
    if (!this.bypassRules || this.bypassRules.source !== rules) {
      this.bypassRules = { source: rules, entries: parseIpList(rules) };
    }
    return this.bypassRules.entries;
  }

  resolveContext(req: RequestLike, opts?: GatewayOptions) {
    return resolveRequestContext(req, this.getTrustedProxiesParsed(), opts);
  }

  isBypassEligible(ctx: Client) {
    if (!this.isInitialized()) return false;
    const bypass = this.auth.bypass;
    if (!bypass || !bypass.enabled) return false;
    if (!ctx || !ctx.clientIp || ctx.clientIp === 'unix') return false;
    return ipMatchesParsed(ctx.clientIp, this.getBypassAllowlistParsed());
  }

  // ---------- 持久化会话读写 ----------

  _loadSessions() {
    this.sessions.clear();
    if (!fs.existsSync(this.sessionsFile)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.sessionsFile, 'utf8'));
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sessions)) return;
      const now = nowMs();
      const ver = Number(this.auth.sessionVersion) || 1;
      for (const s of raw.sessions) {
        if (!s || typeof s !== 'object' || typeof s.idHash !== 'string' || !s.idHash) continue;
        if (Number(s.sessionVersion) !== ver) continue;
        if (this._isExpired(s, now)) continue;
        this.sessions.set(s.idHash, {
          idHash: s.idHash,
          csrfToken: String(s.csrfToken || crypto.randomBytes(24).toString('hex')),
          type: s.type === 'bypass' ? 'bypass' : 'password',
          remember: !!s.remember,
          sessionVersion: ver,
          createdAt: Number(s.createdAt) || now,
          lastActiveAt: Number(s.lastActiveAt) || now,
          expiresAt: Number(s.expiresAt) || (now + SHORT_TTL_MS),
          idleMs: Number(s.idleMs) || SHORT_IDLE_MS,
          ip: String(s.ip || ''),
          _lastPersistedTouch: Number(s.lastActiveAt) || now,
        });
      }
    } catch (e) {
      this.logger('error', `读取持久化会话失败，已忽略旧会话：${(e as Error).message}`);
    }
  }

  _serializeSessions() {
    const now = nowMs();
    const list = [];
    for (const [idHash, s] of this.sessions.entries()) {
      if (this._isExpired(s, now)) {
        this.sessions.delete(idHash);
        continue;
      }
      list.push({
        idHash: s.idHash,
        csrfToken: s.csrfToken,
        type: s.type,
        remember: s.remember,
        sessionVersion: s.sessionVersion,
        createdAt: s.createdAt,
        lastActiveAt: s.lastActiveAt,
        expiresAt: s.expiresAt,
        idleMs: s.idleMs,
        ip: s.ip,
      });
    }
    return JSON.stringify({
      version: 1,
      sessionVersion: Number(this.auth.sessionVersion) || 1,
      updatedAt: now,
      sessions: list,
    }, null, 2);
  }

  _saveSessionsSync() {
    this.sessionWriter.write(this._serializeSessions());
  }

  _scheduleSaveSessions() {
    this.sessionWriter.schedule(() => ({ contents: this._serializeSessions() }));
  }

  flushSessions() {
    try { this.sessionWriter.flush(); } catch (err) {
      this.logger('error', `退出前写入会话失败：${(err as Error).message}`);
    }
  }

  _isExpired(session: Session | undefined, now: number) {
    if (!session) return true;
    if (Number(session.sessionVersion) !== (Number(this.auth.sessionVersion) || 1)) return true;
    if (now >= Number(session.expiresAt)) return true;
    if (now - Number(session.lastActiveAt) >= Number(session.idleMs)) return true;
    return false;
  }

  createSession({ type = 'password', remember = true, clientIp = '', grantRecoveryCode = false }: SessionOptions = {}) {
    const previous = new Map(this.sessions);
    const now = nowMs();
    // 清理过期会话并按最久未活跃淘汰超额会话
    for (const [k, s] of this.sessions.entries()) {
      if (this._isExpired(s, now)) this.sessions.delete(k);
    }
    while (this.sessions.size >= MAX_SESSIONS) {
      let oldestKey = null;
      let oldestAt = Infinity;
      for (const [k, s] of this.sessions.entries()) {
        if (s.lastActiveAt < oldestAt) {
          oldestAt = s.lastActiveAt;
          oldestKey = k;
        }
      }
      if (oldestKey) this.sessions.delete(oldestKey);
      else break;
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const idHash = sha256Hex(rawToken);
    const csrfToken = crypto.randomBytes(24).toString('hex');
    const ttlMs = remember ? REMEMBER_TTL_MS : SHORT_TTL_MS;
    const idleMs = remember ? REMEMBER_IDLE_MS : SHORT_IDLE_MS;
    const record: Session = {
      idHash,
      csrfToken,
      type: type === 'bypass' ? 'bypass' : 'password',
      remember: !!remember,
      sessionVersion: Number(this.auth.sessionVersion) || 1,
      createdAt: now,
      lastActiveAt: now,
      expiresAt: now + ttlMs,
      idleMs,
      ip: maskIpForLog(clientIp),
      _lastPersistedTouch: now,
      // 只在内存中保留，重启恢复的会话必须重新验证密码。
      recoveryCodeGrantUntil: grantRecoveryCode && type === 'password' ? now + RECOVERY_CODE_GRANT_MS : 0,
    };
    this.sessions.set(idHash, record);
    try { this._saveSessionsSync(); } catch (err) {
      this.sessions = previous;
      throw err;
    }
    return { rawToken, record };
  }

  sessionCookieHeader(rawToken: string, record: Session, ctx: CookieContext) {
    const opts: CookieOptions = {
      path: ctx.cookiePath,
      httpOnly: true,
      sameSite: 'Lax',
      secure: !!ctx.secure,
    };
    if (record.remember) {
      opts.maxAge = Math.max(60, Math.floor((record.expiresAt - nowMs()) / 1000));
    }
    return formatCookie(COOKIE_SESSION, rawToken, opts);
  }

  clearSessionCookieHeader(ctx: CookieContext) {
    return formatCookie(COOKIE_SESSION, '', {
      path: ctx.cookiePath,
      maxAge: 0,
      httpOnly: true,
      sameSite: 'Lax',
      secure: !!ctx.secure,
    });
  }

  bypassPausedCookieHeader(paused: boolean, ctx: CookieContext) {
    return formatCookie(COOKIE_BYPASS_PAUSED, paused ? '1' : '', {
      path: ctx.cookiePath,
      ...(paused ? {} : { maxAge: 0 }),
      httpOnly: true,
      sameSite: 'Lax',
      secure: !!ctx.secure,
    });
  }

  // ---------- 预会话 CSRF Cookie（登录/初始化/免密进入前） ----------

  _signPreCsrf(nonce: string, expiresAt: number) {
    return crypto.createHmac('sha256', this.preCsrfSecret)
      .update(`${nonce}.${expiresAt}`)
      .digest('base64url');
  }

  issuePreCsrf(req: RequestLike, ctx: CookieContext) {
    const cookies = parseCookies(req.headers.cookie);
    const existing = this._verifyPreCsrfCookie(cookies[COOKIE_PRE_CSRF]);
    if (existing) {
      return { token: existing.nonce, setCookie: null };
    }
    const nonce = crypto.randomBytes(24).toString('hex');
    const expiresAt = nowMs() + PRE_CSRF_TTL_MS;
    const sig = this._signPreCsrf(nonce, expiresAt);
    const cookieVal = `${nonce}.${expiresAt}.${sig}`;
    const setCookie = formatCookie(COOKIE_PRE_CSRF, cookieVal, {
      path: ctx.cookiePath,
      maxAge: Math.floor(PRE_CSRF_TTL_MS / 1000),
      httpOnly: true,
      sameSite: 'Lax',
      secure: !!ctx.secure,
    });
    return { token: nonce, setCookie };
  }

  _verifyPreCsrfCookie(raw: unknown) {
    const s = String(raw || '');
    const parts = s.split('.');
    if (parts.length !== 3) return null;
    const [nonce, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!nonce || !Number.isFinite(exp) || exp <= nowMs()) return null;
    const expected = this._signPreCsrf(nonce, exp);
    if (!safeEqualText(sig, expected)) return null;
    return { nonce, expiresAt: exp };
  }

  verifyPreCsrf(req: RequestLike) {
    const cookies = parseCookies(req.headers.cookie);
    const parsed = this._verifyPreCsrfCookie(cookies[COOKIE_PRE_CSRF]);
    if (!parsed) return false;
    const header = String(req.headers['x-csrf-token'] || '').trim();
    return safeEqualText(header, parsed.nonce);
  }

  // ---------- 读取与校验会话 ----------

  authenticateRequest(req: RequestLike, ctx: Client, { isPoll = false } = {}) {
    if (this.isCorrupt()) {
      return { ok: false, corrupt: true, session: null };
    }
    const cookies = parseCookies(req.headers.cookie);
    const rawToken = cookies[COOKIE_SESSION];
    if (!rawToken) return { ok: false, session: null };
    const idHash = sha256Hex(rawToken);
    const session = this.sessions.get(idHash);
    if (!session) return { ok: false, session: null };

    const now = nowMs();
    if (this._isExpired(session, now)) {
      this.sessions.delete(idHash);
      this._scheduleSaveSessions();
      return { ok: false, session: null, expired: true };
    }

    // 免密会话每次请求按当前白名单和可信代理配置重新判定
    if (session.type === 'bypass' && !this.isBypassEligible(ctx)) {
      this.sessions.delete(idHash);
      this._scheduleSaveSessions();
      return { ok: false, session: null, bypassRevoked: true };
    }

    // 后台轮询（X-AniRSS-Poll: 1）不延长空闲有效期
    if (!isPoll) {
      session.lastActiveAt = now;
      if (now - (session._lastPersistedTouch || 0) >= TOUCH_PERSIST_INTERVAL_MS) {
        session._lastPersistedTouch = now;
        this._scheduleSaveSessions();
      }
    }
    return { ok: true, session, idHash };
  }

  verifyWriteRequest(req: RequestLike, ctx: Context, { session = null, requirePreCsrf = false }: { session?: Session | null; requirePreCsrf?: boolean } = {}) {
    const originCheck = checkOriginPolicy(req, ctx, { externalOrigin: this.externalOrigin });
    if (!originCheck.ok) {
      throw httpError(403, originCheck.message, originCheck.code);
    }
    if (session) {
      const header = String(req.headers['x-csrf-token'] || '').trim();
      if (!safeEqualText(header, session.csrfToken)) {
        throw httpError(403, 'CSRF 校验失败，请刷新页面后重试', 'CSRF_FAILED');
      }
      return;
    }
    if (requirePreCsrf || originCheck.tlsTerminatedSameHost) {
      if (!this.verifyPreCsrf(req)) {
        throw httpError(403, 'CSRF 校验失败，请刷新页面后重试', 'CSRF_FAILED');
      }
    }
  }

  // ---------- 业务动作：环境变量初始化、首次设置、登录、免密、退出、改密、吊销、安全配置 ----------

  _commitAuth(changes: Partial<AuthConfig>) {
    this.store.save({
      ...this.store.data,
      auth: { ...this.auth, ...changes, updatedAt: nowMs() },
    });
  }

  _commitCredentials(username: string, passwordHash: string) {
    this._commitAuth({
      username,
      passwordHash,
      initialized: true,
      sessionVersion: this.auth.sessionVersion + 1,
      recoveryCodeHash: '',
      recoveryCodeMask: '',
      recoveryCodePrompt: true,
    });
    this.sessions.clear();
  }

  async initFromEnv() {
    if (this.isCorrupt()) {
      console.error(`[anirss] ${this.corruptMessage()}`);
      return false;
    }
    const envPass = process.env.ANIRSS_AUTH_PASS;
    if (envPass === undefined || envPass === '') return false;
    if (this.isInitialized()) return false;

    const envUser = process.env.ANIRSS_AUTH_USER || 'admin';
    const username = validateUsername(envUser);
    validatePassword(envPass, 'ANIRSS_AUTH_PASS');
    const hash = await hashPassword(envPass, this.hashLimiter);
    this._commitCredentials(username, hash);
    this._saveSessionsSync();
    this.logger('info', `已通过环境变量完成管理员初始化（用户：${username}）`);
    return true;
  }

  async setup(input: Input, ctx: Client) {
    if (this.isCorrupt()) throw httpError(503, this.corruptMessage(), 'AUTH_CORRUPT');
    const rateKey = `setup:${ctx.clientIp || 'unknown'}`;
    const rate = this.limiter.check(rateKey);
    if (!rate.allowed) {
      const err: RateError = httpError(429, `操作过于频繁，请在 ${rate.retryAfter} 秒后重试`, 'AUTH_RATE_LIMITED');
      err.retryAfter = rate.retryAfter;
      throw err;
    }

    if (this.isInitialized() || this.setupPending) {
      throw httpError(409, '管理员账号已初始化，请直接登录', 'ALREADY_INITIALIZED');
    }

    const src = input || {};
    const username = validateUsername(src.username !== undefined && src.username !== '' ? src.username : 'admin');
    const password = validatePassword(src.password, '管理员密码');
    const remember = src.remember !== false;

    this.setupPending = true;
    try {
      const hash = await hashPassword(password, this.hashLimiter);
      if (this.isInitialized()) {
        throw httpError(409, '管理员账号已初始化，请直接登录', 'ALREADY_INITIALIZED');
      }
      this._commitCredentials(username, hash);
      const { rawToken, record } = this.createSession({ remember, clientIp: ctx.clientIp, grantRecoveryCode: true });
      this.limiter.recordSuccess(rateKey);
      this.logger('info', `管理员账号初始化完成（用户：${username}，来源：${maskIpForLog(ctx.clientIp)}）`);
      return { rawToken, record, username };
    } catch (e) {
      if (e && (e as NodeJS.ErrnoException).code !== 'ALREADY_INITIALIZED') {
        this.limiter.recordFailure(rateKey);
      }
      throw e;
    } finally {
      this.setupPending = false;
    }
  }

  async login(input: Input, ctx: Client) {
    if (this.isCorrupt()) throw httpError(503, this.corruptMessage(), 'AUTH_CORRUPT');
    if (!this.isInitialized()) {
      throw httpError(401, '尚未设置管理员密码，请先完成初始化', 'AUTH_SETUP_REQUIRED');
    }
    const rateKey = `login:${ctx.clientIp || 'unknown'}`;
    const rate = this.limiter.check(rateKey);
    if (!rate.allowed) {
      const err: RateError = httpError(429, `尝试次数过多，请在 ${rate.retryAfter} 秒后重试`, 'AUTH_RATE_LIMITED');
      err.retryAfter = rate.retryAfter;
      throw err;
    }

    const src = input || {};
    const username = typeof src.username === 'string' ? src.username.trim() : '';
    const password = typeof src.password === 'string' ? src.password : '';
    const remember = src.remember !== false;

    if (!username || username.length > MAX_USERNAME_LEN || !password || password.length > MAX_PASSWORD_LEN) {
      const failInfo = this.limiter.recordFailure(rateKey);
      if (failInfo.shouldLog) {
        this.logger('warn', `登录失败（来源：${maskIpForLog(ctx.clientIp)}，累计 ${failInfo.failures} 次${failInfo.suppressed ? `，已折叠 ${failInfo.suppressed} 条` : ''}）`);
      }
      throw httpError(401, '用户名或密码错误', 'INVALID_CREDENTIALS');
    }

    // 无论用户名是否正确都跑完 scrypt，避免通过响应时间区分用户名是否存在
    const { passwordHash, username: adminUsername, sessionVersion } = this.auth;
    const passOk = await verifyPassword(password, passwordHash, this.hashLimiter);
    this.requireCurrentSessionVersion(sessionVersion);
    const userOk = safeEqualText(username, adminUsername);
    if (!passOk || !userOk) {
      const failInfo = this.limiter.recordFailure(rateKey);
      if (failInfo.shouldLog) {
        const lockNote = failInfo.retryAfter ? `，已冷却 ${failInfo.retryAfter} 秒` : '';
        this.logger('warn', `登录失败（来源：${maskIpForLog(ctx.clientIp)}，累计 ${failInfo.failures} 次${lockNote}${failInfo.suppressed ? `，已折叠 ${failInfo.suppressed} 条` : ''}）`);
      }
      throw httpError(401, '用户名或密码错误', 'INVALID_CREDENTIALS');
    }

    this.limiter.recordSuccess(rateKey);
    const { rawToken, record } = this.createSession({ type: 'password', remember, clientIp: ctx.clientIp });
    return { rawToken, record, username: this.auth.username };
  }

  bypassLogin(ctx: Client) {
    if (this.isCorrupt()) throw httpError(503, this.corruptMessage(), 'AUTH_CORRUPT');
    if (!this.isInitialized()) {
      throw httpError(401, '尚未设置管理员密码，请先完成初始化', 'AUTH_SETUP_REQUIRED');
    }
    if (!this.isBypassEligible(ctx)) {
      throw httpError(403, '当前来源不在免密白名单内', 'BYPASS_DENIED');
    }
    const { rawToken, record } = this.createSession({ type: 'bypass', remember: false, clientIp: ctx.clientIp });
    return { rawToken, record, username: this.auth.username };
  }

  logout(idHash: string, session?: Session | null) {
    const previous = this.sessions.get(idHash);
    if (previous) this.sessions.delete(idHash);
    try { this._saveSessionsSync(); } catch (err) {
      if (previous) this.sessions.set(idHash, previous);
      throw err;
    }
    const pauseBypass = !!(session && session.type === 'bypass');
    return { pauseBypass };
  }

  requireCurrentSessionVersion(sessionVersion: number) {
    if (this.auth.sessionVersion !== sessionVersion) {
      throw httpError(409, '登录状态或管理员密码已变更，请重试', 'AUTH_CHANGED');
    }
  }

  async confirmCurrentPassword(password: unknown) {
    const { passwordHash, sessionVersion } = this.auth;
    const valid = await verifyPassword(password, passwordHash, this.hashLimiter);
    if (!valid) throw httpError(403, '当前密码不正确', 'INVALID_CURRENT_PASSWORD');
    return sessionVersion;
  }

  async changePassword(input: Input, ctx: Client) {
    if (this.isCorrupt()) throw httpError(503, this.corruptMessage(), 'AUTH_CORRUPT');
    if (!this.isInitialized()) throw httpError(401, '尚未初始化管理员账号', 'AUTH_SETUP_REQUIRED');
    const src = input || {};
    const currentPassword = typeof src.currentPassword === 'string' ? src.currentPassword : '';
    if (!currentPassword) throw badRequest('请输入当前密码', 'EMPTY_CURRENT_PASSWORD');
    const sessionVersion = await this.confirmCurrentPassword(currentPassword);

    const nextUsername = src.username !== undefined && String(src.username).trim()
      ? validateUsername(src.username)
      : this.auth.username;
    const nextPassword = validatePassword(src.newPassword, '新密码');
    const hash = await hashPassword(nextPassword, this.hashLimiter);
    this.requireCurrentSessionVersion(sessionVersion);

    this._commitCredentials(nextUsername, hash);

    // 改密后为当前操作者签发新会话，旧会话已全部同步吊销
    const { rawToken, record } = this.createSession({ clientIp: ctx.clientIp, grantRecoveryCode: true });
    this.logger('info', `管理员密码已修改并吊销全部旧会话（来源：${maskIpForLog(ctx.clientIp)}）`);
    return { rawToken, record, username: nextUsername };
  }

  async revokeAllSessions(input: Input, ctx: Client) {
    if (this.isCorrupt()) throw httpError(503, this.corruptMessage(), 'AUTH_CORRUPT');
    const src = input || {};
    const currentPassword = typeof src.currentPassword === 'string' ? src.currentPassword : '';
    if (!currentPassword) throw badRequest('请输入当前密码以确认注销全部设备', 'EMPTY_CURRENT_PASSWORD');
    const sessionVersion = await this.confirmCurrentPassword(currentPassword);

    this.requireCurrentSessionVersion(sessionVersion);
    const count = this.sessions.size;
    this._commitAuth({ sessionVersion: this.auth.sessionVersion + 1 });
    this.sessions.clear();
    this._saveSessionsSync();
    this.logger('info', `已注销全部设备会话（共 ${count} 个，来源：${maskIpForLog(ctx.clientIp)}）`);
    return { revoked: count };
  }

  async updateSecuritySettings(input: Input, ctx: Client) {
    if (this.isCorrupt()) throw httpError(503, this.corruptMessage(), 'AUTH_CORRUPT');
    const src = input || {};
    const currentPassword = typeof src.currentPassword === 'string' ? src.currentPassword : '';
    if (!currentPassword) throw badRequest('修改安全设置需要验证当前密码', 'EMPTY_CURRENT_PASSWORD');
    const sessionVersion = await this.confirmCurrentPassword(currentPassword);

    this.requireCurrentSessionVersion(sessionVersion);
    const nextBypassEnabled = src.bypassEnabled !== undefined ? !!src.bypassEnabled : !!this.auth.bypass.enabled;
    const nextAllowlist = src.bypassAllowlist !== undefined
      ? parseIpList(src.bypassAllowlist, { strict: true, label: '免密白名单' }).map((e) => e.raw)
      : [...(this.auth.bypass.allowlist || [])];
    const nextTrustedProxies = src.trustedProxies !== undefined
      ? parseIpList(src.trustedProxies, { strict: true, label: '可信反向代理' }).map((e) => e.raw)
      : [...(this.auth.trustedProxies || [])];

    if (nextBypassEnabled && !nextAllowlist.length) {
      throw badRequest('开启免密登录前请至少填写一条允许的 IP 或 CIDR 网段', 'EMPTY_BYPASS_ALLOWLIST');
    }

    this._commitAuth({
      bypass: { enabled: nextBypassEnabled, allowlist: nextAllowlist },
      trustedProxies: nextTrustedProxies,
    });

    // 清理已不再满足新白名单的免密会话并立即落盘
    if (!nextBypassEnabled) {
      let removed = 0;
      for (const [k, s] of this.sessions.entries()) {
        if (s.type === 'bypass') {
          this.sessions.delete(k);
          removed++;
        }
      }
      if (removed > 0) this._saveSessionsSync();
    }

    this.logger('info', `安全访问设置已更新：免密白名单 ${nextBypassEnabled ? `已开启（${nextAllowlist.length} 条）` : '已关闭'}，可信反代 ${nextTrustedProxies.length} 条（来源：${maskIpForLog(ctx.clientIp)}）`);
    return this.publicSecurity(ctx);
  }

  _checkRecoveryRate(action: string, ctx: Client) {
    const key = `recovery:${action}:${ctx.clientIp || 'unknown'}`;
    const rate = this.recoveryLimiter.check(key);
    if (!rate.allowed) {
      const err: RateError = httpError(429, `操作过于频繁，请在 ${rate.retryAfter} 秒后重试`, 'AUTH_RATE_LIMITED');
      err.retryAfter = rate.retryAfter;
      throw err;
    }
    return key;
  }

  canGenerateRecoveryCodeWithoutPassword(session?: Session | null) {
    const now = nowMs();
    return session?.type === 'password' && (session.recoveryCodeGrantUntil ?? 0) > now &&
      !this.auth.recoveryCodeHash && !this._isExpired(session, now);
  }

  async generateRecoveryCode(input: Input, ctx: Client, idHash: string) {
    const currentPassword = typeof input?.currentPassword === 'string' ? input.currentPassword : '';
    const session = this.sessions.get(idHash);
    if (!currentPassword && !this.canGenerateRecoveryCodeWithoutPassword(session)) {
      throw badRequest('生成恢复码需要验证当前密码', 'EMPTY_CURRENT_PASSWORD');
    }
    const rateKey = this._checkRecoveryRate('generate', ctx);
    const previousHash = this.auth.recoveryCodeHash;
    if (currentPassword) {
      let sessionVersion;
      try {
        sessionVersion = await this.confirmCurrentPassword(currentPassword);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code === 'INVALID_CURRENT_PASSWORD') this.recoveryLimiter.recordFailure(rateKey);
        throw err;
      }
      this.requireCurrentSessionVersion(sessionVersion);
    }
    if (!session || this._isExpired(this.sessions.get(idHash), nowMs())) {
      throw httpError(401, '请先登录', 'AUTH_REQUIRED');
    }
    if (this.auth.recoveryCodeHash !== previousHash) {
      throw httpError(409, '恢复码已更新，请重试', 'RECOVERY_CODE_CHANGED');
    }

    const rawCode = crypto.randomBytes(16).toString('hex');
    this._commitAuth({
      recoveryCodeHash: sha256Hex(rawCode),
      recoveryCodeMask: `${rawCode.slice(0, 4)}${'*'.repeat(24)}${rawCode.slice(-4)}`,
      recoveryCodePrompt: false,
    });
    session.recoveryCodeGrantUntil = 0;
    this.recoveryLimiter.recordSuccess(rateKey);
    this.logger('info', `已生成管理员恢复码（来源：${maskIpForLog(ctx.clientIp)}）`);
    return rawCode.match(/.{8}/g)!.join('-');
  }

  async recoverPassword(input: Input, ctx: Client) {
    if (this.isCorrupt()) throw httpError(503, this.corruptMessage(), 'AUTH_CORRUPT');
    const rateKey = this._checkRecoveryRate('reset', ctx);
    const rawCode = typeof input?.recoveryCode === 'string' ? input.recoveryCode : '';
    const code = rawCode.trim().replaceAll('-', '').toLowerCase();
    const codeHash = /^[a-f0-9]{32}$/.test(code) ? sha256Hex(code) : '';
    try {
      if (!this.isInitialized() || !safeEqualText(codeHash, this.auth.recoveryCodeHash)) {
        throw httpError(401, '恢复码无效或已使用', 'INVALID_RECOVERY_CODE');
      }
      await this.resetPassword(input?.newPassword, { source: '一次性恢复码', codeHash });
      this.recoveryLimiter.recordSuccess(rateKey);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'INVALID_RECOVERY_CODE') {
        const failure = this.recoveryLimiter.recordFailure(rateKey);
        if (failure.shouldLog) this.logger('warn', `恢复码验证失败（来源：${maskIpForLog(ctx.clientIp)}，累计 ${failure.failures} 次）`);
      }
      throw err;
    }
  }

  async resetPassword(newPassword: unknown, { username: nextUsername, source, codeHash }: { username?: string; source?: string; codeHash?: string } = {}) {
    const { sessionVersion } = this.auth;
    const username = nextUsername && String(nextUsername).trim()
      ? validateUsername(nextUsername)
      : (this.auth.username || 'admin');
    const valid = validatePassword(newPassword, '新密码');
    const hash = await hashPassword(valid, this.hashLimiter);

    if (codeHash && !safeEqualText(codeHash, this.auth.recoveryCodeHash)) {
      throw httpError(401, '恢复码无效或已使用', 'INVALID_RECOVERY_CODE');
    }
    this.requireCurrentSessionVersion(sessionVersion);
    this._commitCredentials(username, hash);
    this._corruptError = '';
    try {
      this._saveSessionsSync();
    } catch (err) {
      // 已经落盘的会话版本会在加载时淘汰旧会话。
      this.logger('error', `密码已重置，写入空会话列表失败：${(err as Error).message}`);
      this._scheduleSaveSessions();
    }
    this.logger('info', `已通过${source || '本地管理员命令'}重置管理员密码并吊销全部旧会话（用户：${username}）`);
    return { username };
  }

  publicSecurity(ctx: Client, session?: Session | null) {
    return {
      username: this.auth.username || 'admin',
      initialized: this.isInitialized(),
      activeSessions: this.sessions.size,
      hasRecoveryCode: !!this.auth.recoveryCodeHash,
      recoveryCodeMask: this.auth.recoveryCodeMask,
      recoveryCodePrompt: this.auth.recoveryCodePrompt,
      canGenerateRecoveryCodeWithoutPassword: this.canGenerateRecoveryCodeWithoutPassword(session),
      bypass: {
        enabled: !!(this.auth.bypass && this.auth.bypass.enabled),
        allowlist: [...((this.auth.bypass && this.auth.bypass.allowlist) || [])],
      },
      trustedProxies: [...(this.auth.trustedProxies || [])],
      envTrustedProxies: this.envTrustedProxies.map((e) => e.raw),
      currentClientIp: ctx ? ctx.clientIp : '',
      currentPeerIp: ctx ? ctx.peerIp : '',
      viaTrustedProxy: ctx ? !!ctx.trustedProxy : false,
    };
  }

  statusPayload(req: RequestLike, ctx: Context) {
    if (this.isCorrupt()) {
      return {
        body: {
          corrupt: true,
          initialized: true,
          authenticated: false,
          error: this.corruptMessage(),
        },
        setCookies: [],
      };
    }
    const cookies = parseCookies(req.headers.cookie);
    const bypassPaused = cookies[COOKIE_BYPASS_PAUSED] === '1';
    const authRes = this.authenticateRequest(req, ctx, { isPoll: true });
    if (authRes.ok && authRes.session) {
      return {
        body: {
          corrupt: false,
          initialized: true,
          authenticated: true,
          username: this.auth.username,
          sessionType: authRes.session.type,
          csrfToken: authRes.session.csrfToken,
          bypassEligible: this.isBypassEligible(ctx),
          bypassPaused: false,
          security: this.publicSecurity(ctx, authRes.session),
        },
        setCookies: [],
      };
    }
    const pre = this.issuePreCsrf(req, ctx);
    const setCookies = pre.setCookie ? [pre.setCookie] : [];
    return {
      body: {
        corrupt: false,
        initialized: this.isInitialized(),
        authenticated: false,
        username: this.isInitialized() ? this.auth.username : 'admin',
        csrfToken: pre.token,
        bypassEligible: this.isBypassEligible(ctx),
        bypassPaused,
        currentClientIp: ctx.clientIp,
      },
      setCookies,
    };
  }
}

export {
  AuthManager,
  AuthRateLimiter,
  HashLimiter,
  defaultAuthConfig,
  hashPassword,
  verifyPassword,
  parsePasswordHash,
  validateUsername,
  validatePassword,
  parseCookies,
  formatCookie,
  normalizeCookiePath,
  resolveRequestContext,
  checkOriginPolicy,
  maskIpForLog,
  COOKIE_SESSION,
  COOKIE_PRE_CSRF,
  COOKIE_BYPASS_PAUSED,
};
