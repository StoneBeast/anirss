import type { Store } from './store';
import type { Subscription, StoreData, DownloadRecord } from './store-model';
import type { FeedItem } from './rss';
import type { HomeMeta } from './meta';
import type { SearchGroup } from './search-groups';
import { defaultData } from './store';
import connectionTargets = require('./connection-targets');
const { qbFingerprint, qbTargetKey, sameQbTarget, proxyTargetKey, sameProxyTarget } = connectionTargets;
import utilModule = require('./util');
const {
  APP_VERSION,
  uid,
  nowMs,
  httpError,
  badRequest,
  normalizeBaseUrl,
  validateFeedUrl,
  composeUrl,
  compileFilters,
  matchTitle,
  isMagnet,
  filenameFromUrl,
  looksLikeHtml,
  isHttpUrl,
  truncate,
  clampNumber,
  parseBool,
  todayStart,
  guessEpisode,
  ByteLruCache,
} = utilModule;
import { fetchFeed } from './rss';
import { fetchBuffer, isHtmlResponse } from './http';
import outboundModule = require('./outbound');
const { allowLocalFetch } = outboundModule;
import { createLimiter } from './limiter';
import qbModule = require('./qb');
const { QBClient } = qbModule;
import extrasModule = require('./extras');
const { ExtrasService } = extrasModule;
import { getLibrary, resolveSubscriptionDownload, resolveDownloadDirectory } from './library-paths';
import { parseTorrentInfo, magnetInfoHash } from './bencode';
import proxyModule = require('./proxy');
const { proxyFor, setProxy, publicProxy: proxyPublic, normalizeProxy, proxyLabel } = proxyModule;
import {
  fetchSubMeta, deriveHomeUrl, cleanFeedTitle, completeResources, fetchMikanSearch, fetchGroupResources, fetchHomeMeta, parseMikanSearch, parseEpisodePage, homeUrlFor, rssUrlFor,
  classifySizeItem, sizeStats, parseSizeText,
} from './meta';

import { compareSubgroup, buildSearchGroup, applySubgroupRss } from './search-groups';

type QbClient = InstanceType<typeof QBClient>;
type QbStatus = (Awaited<ReturnType<QbClient['status']>> & { ok: true; at: number })
  | { ok: false; error: string; at: number };
type SubgroupStats = Awaited<ReturnType<Engine['fetchSubgroupRssOnce']>>;
type Base = StoreData['bases'][number];
// 兼容旧搜索源单独提供的 enclosure 字段。
type SearchInfo = { bangumiId: string; subgroupId: string; title: string; subgroupName: string };
type SearchFeed = { title: string; items: { title: string; link: string; enclosure?: string; info?: SearchInfo }[] };
type ImageData = { at: number; buffer: Buffer; contentType: string };
type Cached<T> = { at: number; data: T };
type CheckOptions = { reason?: string; includeExisting?: boolean; seedOnly?: boolean; download?: boolean };
type ImportConfig = Input & { qb?: Input; proxy?: Input; hardlink?: Input };
type Input = Record<string, unknown>;
type ProxyInput = Input & { proxy?: Input };
type QbInput = Input & { password?: string };
type DownloadTarget = Pick<DownloadRecord, 'torrentUrl' | 'savePath' | 'category' | 'tags'>;
type EngineError = Error & { code?: string; status?: number; debug?: { hasCookie?: boolean } };
type Group = ReturnType<typeof buildSearchGroup> & {
  resourcesLoaded?: boolean;
  pendingHome?: Promise<HomeMeta | null>;
  build?: (home: HomeMeta) => ReturnType<typeof buildSearchGroup>;
};
interface SearchData {
  query: string;
  baseId: string;
  baseName: string;
  searchedAt: number;
  partial: boolean;
  totalEpisodes: number;
  results: Group['result'][];
}
interface SearchJob {
  key: string;
  at: number;
  t0: number;
  base: Base;
  query: string;
  timings: Record<string, number | boolean>;
  data: SearchData | null;
  groups: Group[];
  enriched: boolean;
  core?: Promise<SearchData>;
  enrichPromise: Promise<void> | null;
}

const MAX_PREVIEW_ITEMS = 150;
const MAX_DOWNLOADS = 1500;
const MAX_LOGS = 300;

// 站点搜索的并发与超时上限。
// 实测 Mikan 单条请求 p90 ≈ 1.5~2s，12 个单集页 4 并发要 3 轮、6 并发只要 2 轮；
// 再高（8/12）会出现 20s 级慢响应，所以 6 条在飞是「轮数」与「站点耐受」的折中。
// 单集页 / 主页 / 字幕组 RSS 混发时并发一高同样变慢，因此共用同一个 host 级闸门（limiter.js）。
const SEARCH_MAX_INFLIGHT = 6;
// 下面几个 deadline 是「整个请求」的上限：http.js 的 timeout 只约束连接空闲，
// 站点慢速回传时单条请求能拖到 20~30s，必须另有硬上限。
const SEARCH_FEED_DEADLINE = 8000;
const SEARCH_EPISODE_DEADLINE = 5000;
const SEARCH_EPISODE_BUDGET = 8000;
// 慢主页沿用同一请求，首屏只短等，余下时间交给 full。
const SEARCH_HOME_DEADLINE = 40000;
const SEARCH_HOME_PREVIEW = 1000;
const SEARCH_RSS_DEADLINE = 5000;
const SEARCH_WORKS_DEADLINE = 12000;
// 一次搜索最长等待：超出就返回已经拿到的部分，不再空等
const SEARCH_CORE_BUDGET = 12000;
const SEARCH_BUDGET = 14000;
const SEARCH_SLOW_RSS_BUDGET = 2 * SEARCH_RSS_DEADLINE;
const SEARCH_JOB_TTL = 5 * 60000;

/** 在剩余预算内等待 promise；超时只是提前返回，不取消已经发出的请求 */
async function raceBudget(promise: Promise<unknown>, deadlineAt: number, onTimeout: () => void) {
  const remain = deadlineAt - nowMs();
  if (!(remain > 0)) {
    if (onTimeout) onTimeout();
    return;
  }
  let timer = null;
  const timeout = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      if (onTimeout) onTimeout();
      resolve();
    }, remain);
    if (timer.unref) timer.unref();
  });
  try {
    await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** 等一个 promise，超时就用兜底值；不取消原任务（它完成后仍会写缓存，下次搜索直接用） */
function withTimeout<T, F>(promise: Promise<T>, ms: number, fallback: F) {
  return new Promise<T | F>((resolve) => {
    let settled = false;
    const done = (value: T | F) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const timer = setTimeout(() => done(fallback), Math.max(0, ms));
    if (timer.unref) timer.unref();
    promise.then((value) => { clearTimeout(timer); done(value); },
      () => { clearTimeout(timer); done(fallback); });
  });
}

function sortByNewest<T extends { createdAt?: number }>(list: T[]) {
  return list.slice().sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
}

class Engine {
  cache = new Map<string, { at: number; feedTitle: string; items: ReturnType<Engine['annotateItems']> }>();
  checking = new Set<string>();
  maxConcurrent = 2;
  startedAt = nowMs();
  qbClientKey = '';
  // 封面/远程图片按字节预算淘汰（单图上限 8MB，按条数淘汰最坏能吃掉数百 MB 内存）
  coverCache = new ByteLruCache<ImageData>(64 * 1024 * 1024, 200);
  resolveCache = new Map<string, Cached<{ url: string; name: string; feedTitle: string; meta: HomeMeta | null }>>();
  // 站点搜索：job 级缓存（core 与 full 共享抓取结果）+ 各类出站请求的 in-flight 去重
  searchJobs = new Map<string, SearchJob>();
  searchFeedCache = new Map<string, Cached<SearchFeed>>();
  searchWorksCache = new Map<string, Cached<ReturnType<typeof parseMikanSearch>>>();
  worksPending = new Map<string, Promise<ReturnType<typeof parseMikanSearch>>>();
  episodePending = new Map<string, Promise<ReturnType<typeof parseEpisodePage>>>();
  homePending = new Map<string, Promise<HomeMeta>>();
  subgroupPending = new Map<string, Promise<SubgroupStats>>();
  // 每个站点一条请求队列，避免搜索把站点打爆（见 limiter.js）
  searchLimiters = new Map<string, ReturnType<typeof createLimiter>>();
  episodeCache = new Map<string, Cached<ReturnType<typeof parseEpisodePage>>>();
  homeMetaCache = new Map<string, Cached<HomeMeta>>();
  subgroupCache = new Map<string, Cached<SubgroupStats>>();
  imageCache = new ByteLruCache<ImageData>(64 * 1024 * 1024, 240);
  ticking = false;
  readonly extras: InstanceType<typeof ExtrasService>;
  private readonly store: Store;
  private queue: { sub: Subscription; opts: CheckOptions }[];
  private qbClient: QbClient | null;
  private qbStatusCache: Cached<QbStatus | null>;
  private pendingQbTest?: { fingerprint?: string } | null;
  private timer: NodeJS.Timeout | null;
  private hardlinkTimer?: NodeJS.Timeout | null;
  private initialCheck?: NodeJS.Timeout;
  private initialHardlink?: NodeJS.Timeout;

  /**
   * 始终取 store 的最新数据对象。
   * 配置变更提交后可能整体替换 store.data，
   * 这里不能缓存引用，否则导入后引擎会一直读写 normalize 之前的旧对象。
   */
  get data() {
    return this.store.data;
  }

  constructor(store: Store) {
    this.store = store;
    this.queue = [];
    this.qbClient = null;
    this.qbStatusCache = { at: 0, data: null };
    this.timer = null;
    this.extras = new ExtrasService(store, { qb: () => this.qb(), log: this.log.bind(this) });
    setProxy(this.data.proxy);
    this.log('info', `AniRSS 追番台 ${APP_VERSION} 已启动`);
    this.sweepStaleDownloads();
    this.store.save();
  }

  sweepStaleDownloads() {
    const cutoff = nowMs() - 15 * 60000;
    let count = 0;
    for (const d of this.data.downloads) {
      if (d.status === 'pending' && Number(d.updatedAt || d.createdAt || 0) < cutoff) {
        d.status = 'failed';
        d.error = '提交状态未知（应用可能中断），可手动重试';
        d.updatedAt = nowMs();
        count++;
      }
    }
    if (count) this.log('info', `已将 ${count} 条超时的提交记录标记为失败`);
  }

  log(level: string, message: string) {
    const entry = { at: nowMs(), level, msg: truncate(message, 600) };
    this.data.logs.unshift(entry);
    if (this.data.logs.length > MAX_LOGS) this.data.logs.length = MAX_LOGS;
    this.store.bump(); // 日志进 /api/state，rev 要动一下让 ETag 失效
    const fn = level === 'error' ? console.error : console.log;
    fn(`[${level}] ${entry.msg}`);
  }

  // ---------- qBittorrent ----------

  qb() {
    const cfg = this.data.qb;
    const key = [cfg.baseUrl, cfg.username, cfg.password, cfg.skipTlsVerify ? 1 : 0].join('|');
    if (!this.qbClient || key !== this.qbClientKey) {
      this.qbClient = new QBClient(cfg);
      this.qbClientKey = key;
      this.qbStatusCache = { at: 0, data: null };
    }
    return this.qbClient;
  }

  resetQb() {
    this.qbClient = null;
    this.qbClientKey = '';
    this.qbStatusCache = { at: 0, data: null };
  }

  publicQb() {
    const qb = this.data.qb;
    return {
      baseUrl: qb.baseUrl,
      username: qb.username,
      hasPassword: !!qb.password,
      skipTlsVerify: !!qb.skipTlsVerify,
      verifiedAt: qb.verifiedAt || 0,
      lastTest: qb.lastTest || null,
    };
  }

  publicProxyConfig() {
    return proxyPublic(this.data.proxy);
  }

  saveProxy(input: Input) {
    const src = Object.assign({}, input || {});
    const prev = this.data.proxy;
    const candidate = normalizeProxy({ ...src, password: '' }, prev);
    const sameTarget = sameProxyTarget(candidate, prev);
    const explicitPassword = src.password !== undefined && src.password !== '';
    let passwordCleared = false;
    if (src.clearPassword) {
      src.password = '';
    } else if (explicitPassword) {
      src.password = String(src.password).slice(0, 500);
    } else if (sameTarget) {
      src.password = prev.password;
    } else {
      passwordCleared = !!prev.password;
      src.password = '';
    }
    const next = normalizeProxy(src, prev);
    const changed = JSON.stringify(next) !== JSON.stringify(prev);
    if (changed) {
      this.store.save({ ...this.data, proxy: next });
      setProxy(next);
      this.coverCache.clear();
      this.imageCache.clear();
      this.log('info', `网络代理设置已保存：${next.enabled && next.host ? proxyLabel(next) : '未启用'}${passwordCleared ? '（目标已变更，已清除旧密码）' : ''}`);
    }
    return { ...this.publicProxyConfig(), passwordCleared };
  }

  async testProxy(input: ProxyInput) {
    const src = input || {};
    const testUrl = String(src.url || 'https://mikanime.tv/');
    const rawProxy = Object.assign({}, src.proxy !== undefined ? src.proxy : src);
    const prev = this.data.proxy;
    const candidate = normalizeProxy({ ...rawProxy, password: '' }, prev);
    const sameTarget = sameProxyTarget(candidate, prev);
    if (rawProxy.password === undefined || rawProxy.password === '') {
      rawProxy.password = (sameTarget && rawProxy.useSavedPassword !== false) ? prev.password : '';
    }
    const target = normalizeProxy(rawProxy, prev);
    const startedAt = nowMs();
    try {
      const res = await fetchBuffer(testUrl, {
        timeout: 20000,
        maxBytes: 1024 * 1024,
        proxy: target,
      });
      return {
        ok: true,
        at: nowMs(),
        url: testUrl,
        finalUrl: res.url || testUrl,
        status: res.status,
        bytes: res.buffer.length,
        durationMs: nowMs() - startedAt,
        proxy: proxyPublic(target),
        error: '',
      };
    } catch (error) {
      const e = error as EngineError;
      return {
        ok: false,
        at: nowMs(),
        url: testUrl,
        status: 0,
        bytes: 0,
        durationMs: nowMs() - startedAt,
        proxy: proxyPublic(target),
        error: e.message,
      };
    }
  }

  publicMeta(sub: Subscription) {
    const m = sub.meta || {};
    return {
      homeUrl: m.homeUrl || '',
      cover: m.cover || '',
      hasCover: !!m.cover,
      title: m.title || '',
      bgmUrl: m.bgmUrl || '',
      bgmId: m.bgmId || '',
      airWeekday: m.airWeekday || '',
      episodes: m.episodes || '',
      startDate: m.startDate || '',
      officialSite: m.officialSite || '',
      fetchedAt: Number(m.fetchedAt) || 0,
      error: m.error || '',
    };
  }

  async refreshSubMeta(id: string, opts?: { throwOnError?: boolean }) {
    const sub = this.findSub(id);
    const options = opts || {};
    if (!sub.meta || typeof sub.meta !== 'object') sub.meta = {};
    const homeUrl = deriveHomeUrl(sub.url || '');
    if (!homeUrl) {
      sub.meta.error = '无法从追番地址推导番组主页（需要包含 bangumiId）';
      sub.meta.fetchedAt = nowMs();
      this.store.scheduleSave();
      if (options.throwOnError) throw httpError(400, sub.meta.error, 'NO_HOME_URL');
      return this.publicSub(sub);
    }
    try {
      const meta = await fetchSubMeta(sub.url || '', { proxy: proxyFor('metadata', this.data.proxy) });
      const keep: Record<string, string | number> = {};
      for (const key of ['homeUrl', 'cover', 'title', 'bgmUrl', 'bgmId', 'airWeekday', 'episodes', 'startDate', 'officialSite', 'fetchedAt'] as const) {
        if (meta && meta[key] !== undefined) keep[key] = meta[key];
      }
      sub.meta = { ...sub.meta, ...keep, error: '' };
      sub.meta.homeUrl = sub.meta.homeUrl || homeUrl;
      sub.updatedAt = nowMs();
      this.store.scheduleSave();
      this.log('info', `已更新「${sub.name}」番组信息${meta && meta.title ? `：${meta.title}` : ''}${meta && meta.bgmUrl ? '（含 Bangumi 链接）' : ''}`);
      return this.publicSub(sub);
    } catch (error) {
      const e = error as EngineError;
      // 上游错误可能带有响应正文，公开元数据和日志只保留固定提示。
      const failure = (!e.status || e.status >= 500)
        ? httpError(e.status || 500, '刷新番组信息失败，请稍后重试', e.status ? e.code : 'INTERNAL')
        : e;
      sub.meta.error = failure.message;
      sub.meta.fetchedAt = nowMs();
      sub.updatedAt = nowMs();
      this.store.scheduleSave();
      this.log('error', `更新「${sub.name}」番组信息失败：${failure.message}`);
      if (options.throwOnError) throw failure;
      return this.publicSub(sub);
    }
  }

  async getCover(id: string) {
    const sub = this.findSub(id);
    if (!sub.meta || !sub.meta.cover) {
      await this.refreshSubMeta(sub.id, { throwOnError: true });
    }
    const coverUrl = sub.meta && sub.meta.cover;
    if (!coverUrl) throw httpError(404, '该追番没有可用封面', 'NO_COVER');
    const cacheKey = `${sub.id}|${coverUrl}`;
    const cached = this.coverCache.get(cacheKey);
    if (cached && nowMs() - cached.at < 6 * 3600000) return cached;
    const headers: Record<string, string> = { 'Accept': 'image/avif,image/webp,image/apng,image/*,*/*' };
    if (sub.meta?.homeUrl) headers.Referer = sub.meta.homeUrl;
    const res = await fetchBuffer(coverUrl, {
      timeout: 20000,
      maxBytes: 8 * 1024 * 1024,
      proxy: proxyFor('images', this.data.proxy),
      headers,
    });
    const contentType = String(res.contentType || '').split(';')[0].trim() || 'image/jpeg';
    if (!/^image\//i.test(contentType)) {
      throw httpError(502, `封面返回的不是图片（${contentType || '未知类型'}）`, 'BAD_COVER');
    }
    const item = { at: nowMs(), buffer: res.buffer, contentType };
    this.coverCache.set(cacheKey, item, item.buffer.length);
    return item;
  }

  async testQb(input: QbInput) {
    const src = input || {};
    const stored = this.data.qb;
    const baseUrl = src.baseUrl !== undefined ? normalizeBaseUrl(src.baseUrl) : stored.baseUrl;
    const username = src.username !== undefined ? String(src.username).slice(0, 120) : stored.username;
    const sameTarget = sameQbTarget({ baseUrl, username }, stored);
    let password = src.password;
    if (password === undefined || password === '') {
      password = (sameTarget && src.useSavedPassword !== false) ? stored.password : '';
    }
    const skipTlsVerify = src.skipTlsVerify !== undefined ? !!src.skipTlsVerify : !!stored.skipTlsVerify;
    const cfg = { baseUrl, username, password, skipTlsVerify };
    const pending: { fingerprint?: string } = {};
    this.pendingQbTest = pending;
    try {
      const result = await new QBClient(cfg).test();
      const same = sameTarget &&
        String(password) === stored.password &&
        !!skipTlsVerify === !!stored.skipTlsVerify;
      if (same) stored.verifiedAt = nowMs();
      stored.lastTest = {
        at: nowMs(),
        ok: true,
        baseUrl: cfg.baseUrl,
        version: result.version,
        webapi: result.webapi,
        defaultSavePath: result.defaultSavePath,
        error: '',
      };
      if (!same) pending.fingerprint = qbFingerprint(cfg);
      this.resetQb();
      this.store.save();
      this.log('info', `qBittorrent 连接成功：${result.version}`);
      return { ok: true, ...result, baseUrl: cfg.baseUrl };
    } catch (error) {
      const e = error as EngineError;
      stored.lastTest = {
        at: nowMs(),
        ok: false,
        baseUrl: cfg.baseUrl,
        version: '',
        webapi: '',
        error: e.message,
      };
      this.store.save();
      this.log('error', `qBittorrent 连接测试失败：${e.message}`);
      throw e;
    }
  }

  saveQb(input: Input) {
    const src = input || {};
    const qb = this.data.qb;
    const nextBase = normalizeBaseUrl(src.baseUrl !== undefined ? src.baseUrl : qb.baseUrl);
    const nextUser = String(src.username !== undefined ? src.username : qb.username).slice(0, 120);
    const sameTarget = sameQbTarget({ baseUrl: nextBase, username: nextUser }, qb);
    const explicitPassword = src.password !== undefined && src.password !== '';
    let nextPass = qb.password;
    let passwordCleared = false;
    if (src.clearPassword) {
      nextPass = '';
    } else if (explicitPassword) {
      nextPass = String(src.password).slice(0, 500);
    } else if (!sameTarget) {
      passwordCleared = !!qb.password;
      nextPass = '';
    }
    const nextSkip = src.skipTlsVerify !== undefined ? !!src.skipTlsVerify : !!qb.skipTlsVerify;

    const changed = nextBase !== qb.baseUrl || nextUser !== qb.username ||
      nextPass !== qb.password || nextSkip !== qb.skipTlsVerify;
    const next = { ...qb, configured: true, baseUrl: nextBase, username: nextUser, password: nextPass, skipTlsVerify: nextSkip };
    if (changed) {
      const tested = qb.lastTest?.ok && this.pendingQbTest?.fingerprint === qbFingerprint(next);
      next.verifiedAt = tested && qb.lastTest ? qb.lastTest.at : 0;
      if (!tested) next.lastTest = null;
    }
    this.store.save({ ...this.data, qb: next });
    this.pendingQbTest = null;
    this.resetQb();
    this.log('info', `qBittorrent 连接设置已保存：${nextBase || '(未设置)'}${passwordCleared ? '（目标已变更，已清除旧密码）' : ''}`);
    return { ...this.publicQb(), passwordCleared };
  }

  async qbStatus(force?: boolean) {
    if (!this.data.qb.baseUrl) {
      return { ok: false, error: '尚未配置 qBittorrent 地址', at: nowMs() };
    }
    const now = nowMs();
    if (!force && this.qbStatusCache.data && now - this.qbStatusCache.at < 5000) {
      return this.qbStatusCache.data;
    }
    try {
      const data = await this.qb().status();
      const result: QbStatus = { ok: true, at: now, ...data };
      this.qbStatusCache = { at: now, data: result };
      return result;
    } catch (error) {
      const e = error as EngineError;
      const result: QbStatus = { ok: false, error: e.message, at: now };
      this.qbStatusCache = { at: now, data: result };
      return result;
    }
  }

  // ---------- URL / 校验 ----------

  resolveUrl(input: Input) {
    const src = input || {};
    const baseId = src.baseId == null ? '' : String(src.baseId);
    const pathPart = src.path == null ? '' : String(src.path).trim();
    const rawUrl = src.url == null ? '' : String(src.url).trim();

    if (baseId) {
      const base = this.data.bases.find((b) => b.id === baseId);
      if (!base) throw badRequest('选择的站点基础地址不存在，请重新选择', 'BASE_NOT_FOUND');
      if (!pathPart) throw badRequest('请填写追番路径（基础地址后面的部分）', 'EMPTY_PATH');
      if (/^https?:\/\//i.test(pathPart)) return { url: validateFeedUrl(pathPart), baseId: '', path: '', full: true };
      return { url: validateFeedUrl(composeUrl(base.url, pathPart)), baseId, path: pathPart, full: false };
    }

    const candidate = rawUrl || pathPart;
    if (!candidate) throw badRequest('请选择站点并填写路径，或直接填写完整 RSS 地址', 'EMPTY_URL');
    return { url: validateFeedUrl(candidate), baseId: '', path: '', full: true };
  }

  normalizeSubInput(input: Input, existing: Subscription | null) {
    const src = input || {};
    const old: Partial<Subscription> = existing || {};
    const name = String(src.name !== undefined ? src.name : old.name || '').trim();
    if (!name) throw badRequest('请填写追番名称', 'EMPTY_NAME');
    if (name.length > 80) throw badRequest('追番名称不能超过 80 个字符', 'NAME_TOO_LONG');

    const hasBaseField = src.baseId !== undefined || src.path !== undefined || src.url !== undefined;
    let baseId = src.baseId !== undefined ? String(src.baseId || '') : String(old.baseId || '');
    let pathPart = src.path !== undefined ? String(src.path || '').trim() : String(old.path || '');
    let url;
    if (hasBaseField) {
      if (baseId && pathPart && /^https?:\/\//i.test(pathPart)) {
        url = validateFeedUrl(pathPart);
        baseId = '';
        pathPart = '';
      } else if (baseId) {
        const base = this.data.bases.find((b) => b.id === baseId);
        if (!base) throw badRequest('选择的站点基础地址不存在，请重新选择', 'BASE_NOT_FOUND');
        if (!pathPart) throw badRequest('请填写追番路径（基础地址后面的部分）', 'EMPTY_PATH');
        url = validateFeedUrl(composeUrl(base.url, pathPart));
      } else {
        const candidate = String(src.url !== undefined ? src.url : pathPart || '').trim();
        if (!candidate) throw badRequest('请填写完整 RSS 地址，或选择站点后填写路径', 'EMPTY_URL');
        url = validateFeedUrl(candidate);
        pathPart = '';
      }
    } else {
      url = validateFeedUrl(old.url);
    }

    const include = String(src.include !== undefined ? src.include : old.include || '').slice(0, 8000);
    const exclude = String(src.exclude !== undefined ? src.exclude : old.exclude || '').slice(0, 8000);
    const ignoreCase = src.ignoreCase !== undefined ? !!src.ignoreCase : old.ignoreCase !== false;
    compileFilters(include, exclude, ignoreCase);

    const savePath = String(src.savePath !== undefined ? src.savePath : old.savePath || '').trim().slice(0, 800);
    const libraryId = String(src.libraryId ?? old.libraryId ?? '');
    const librarySeason = Number(src.librarySeason ?? old.librarySeason ?? 0) || 0;
    const seriesName = src.seriesName === undefined ? (old.seriesName || '') : truncate(String(src.seriesName || '').trim() || name, 160);
    if (libraryId) {
      const library = getLibrary(this.data.paths, libraryId);
      if (!savePath) resolveSubscriptionDownload(library, { name, seriesName, librarySeason });
    }
    const category = String(src.category !== undefined ? src.category : old.category || '').trim().slice(0, 120);
    const tags = String(src.tags !== undefined ? src.tags : old.tags || '').trim().slice(0, 200);
    const intervalMin = clampNumber(
      src.intervalMin !== undefined ? src.intervalMin : old.intervalMin,
      1, 1440, 10,
    );
    const maxPerCheck = clampNumber(
      src.maxPerCheck !== undefined ? src.maxPerCheck : old.maxPerCheck,
      1, 50, 5,
    );
    const enabled = src.enabled !== undefined ? parseBool(src.enabled, true) : old.enabled !== false;

    return {
      name,
      baseId,
      path: pathPart,
      url,
      include,
      exclude,
      ignoreCase,
      savePath,
      libraryId,
      librarySeason,
      seriesName,
      category,
      tags,
      intervalMin,
      maxPerCheck,
      enabled,
    };
  }

  // ---------- 追番 ----------

  publicSub(sub: Subscription) {
    const now = nowMs();
    return {
      id: sub.id,
      name: sub.name,
      url: sub.url,
      baseId: sub.baseId || '',
      path: sub.path || '',
      include: sub.include || '',
      exclude: sub.exclude || '',
      ignoreCase: sub.ignoreCase !== false,
      savePath: sub.savePath || '',
      libraryId: sub.libraryId || '',
      librarySeason: sub.librarySeason || 0,
      seriesName: sub.seriesName || '',
      category: sub.category || '',
      tags: sub.tags || '',
      intervalMin: Number(sub.intervalMin) || 10,
      maxPerCheck: Number(sub.maxPerCheck) || 5,
      enabled: sub.enabled !== false,
      createdAt: sub.createdAt || 0,
      updatedAt: sub.updatedAt || 0,
      lastCheck: sub.lastCheck || null,
      lastRunAt: sub.lastRunAt || 0,
      nextCheckAt: this.nextCheckAt(sub),
      seenCount: Object.keys(sub.seen || {}).length,
      checking: this.checking.has(sub.id),
      queued: this.queue.some((job) => job.sub && job.sub.id === sub.id),
      needsSeed: !!sub.needsSeed,
      totalDownloads: sub.totalDownloads || 0,
      lastDownloadAt: sub.lastDownloadAt || 0,
      meta: this.publicMeta(sub),
      now,
    };
  }

  nextCheckAt(sub: Subscription) {
    if (sub.enabled === false) return 0;
    const last = (sub.lastCheck && sub.lastCheck.at) || sub.lastRunAt || sub.createdAt || nowMs();
    return last + (Number(sub.intervalMin) || 10) * 60000;
  }

  findSub(id: string) {
    const sub = this.data.subs.find((s) => s.id === id);
    if (!sub) throw httpError(404, '追番不存在', 'SUB_NOT_FOUND');
    return sub;
  }

  candidateSubUrl(input: Input) {
    const src = input || {};
    const direct = String(src.url || '').trim();
    if (direct && isHttpUrl(direct)) return direct;
    const baseId = String(src.baseId || '');
    const pathPart = String(src.path || '').trim();
    if (baseId && pathPart) {
      const base = this.data.bases.find((b) => b.id === baseId);
      if (base) {
        try { return composeUrl(base.url, pathPart); } catch { /* ignore */ }
      }
    }
    return '';
  }

  /** 从追番地址解析名称：优先 Mikan 番组标题，其次清理后的 RSS 标题 */
  async resolveName(input: Input | string) {
    const url = typeof input === 'string' ? input : this.candidateSubUrl(input);
    const feedUrl = validateFeedUrl(url);
    const cached = this.resolveCache.get(feedUrl);
    if (cached && nowMs() - cached.at < 10 * 60000) return cached.data;

    let feedTitle = '';
    let meta = null;
    let warning = '';
    const home = deriveHomeUrl(feedUrl);
    const [feedRes, metaRes] = await Promise.allSettled([
      fetchFeed(feedUrl, { timeout: 15000, proxy: proxyFor('rss', this.data.proxy) }),
      home ? fetchSubMeta(feedUrl, { timeout: 20000, proxy: proxyFor('metadata', this.data.proxy) }) : Promise.resolve(null),
    ]);
    if (feedRes.status === 'fulfilled') feedTitle = feedRes.value.title || '';
    else warning = feedRes.reason && feedRes.reason.message ? feedRes.reason.message : 'RSS 拉取失败';
    if (metaRes.status === 'fulfilled' && metaRes.value) meta = metaRes.value;
    else if (metaRes.status === 'rejected') warning = warning ? `${warning}；番组信息获取失败` : '番组信息获取失败';

    const name = (meta && meta.title ? meta.title : '') || cleanFeedTitle(feedTitle);
    if (!name) {
      throw httpError(502, `无法从追番地址获取名称（${truncate(feedUrl, 90)}）：${warning || '没有可用标题'}`, 'RESOLVE_FAILED');
    }
    const data = { url: feedUrl, name: truncate(name, 80), feedTitle, meta };
    this.resolveCache.set(feedUrl, { at: nowMs(), data });
    if (this.resolveCache.size > 100) {
      const first = this.resolveCache.keys().next().value;
      if (first !== undefined) this.resolveCache.delete(first);
    }
    return data;
  }

  async createSub(input: Input) {
    const src = Object.assign({}, input || {});
    if (!String(src.name || '').trim()) {
      try {
        const resolved = await this.resolveName(src);
        src.name = resolved.name;
      } catch { /* 交给 normalizeSubInput 报“请填写追番名称” */ }
    }
    const norm = this.normalizeSubInput(src, null);
    const ts = nowMs();
    const sub: Subscription = {
      id: uid('s_'),
      ...norm,
      seen: {},
      skippedItemKeys: [],
      needsSeed: !parseBool(src.downloadExisting, false),
      totalDownloads: 0,
      lastDownloadAt: 0,
      lastCheck: null,
      lastRunAt: 0,
      createdAt: ts,
      updatedAt: ts,
    };
    this.data.subs.unshift(sub);
    this.store.save();
    this.log('info', `新增追番「${sub.name}」：${sub.url}`);
    let result = null;
    let warning = '';
    try {
      result = await this.checkSub(sub, {
        download: !!parseBool(src.downloadExisting, false),
        seedOnly: sub.needsSeed,
        reason: 'create',
      });
    } catch (error) {
      const e = error as EngineError;
      warning = e.message;
      if (!sub.lastCheck) {
        sub.lastCheck = { at: nowMs(), ok: false, error: e.message, newCount: 0, downloaded: 0, failed: 0 };
        sub.lastRunAt = nowMs();
      }
      this.store.save();
    }
    if (parseBool(src.fetchMeta, true)) {
      try {
        await this.refreshSubMeta(sub.id);
      } catch (error) {
        const e = error as EngineError;
        warning = warning ? `${warning}；番组信息获取失败：${e.message}` : `番组信息获取失败：${e.message}`;
      }
    }
    return { sub: this.publicSub(sub), check: result, warning };
  }

  updateSub(id: string, input: Input) {
    const sub = this.findSub(id);
    const norm = this.normalizeSubInput(input, sub);
    const urlChanged = norm.url !== sub.url;
    Object.assign(sub, norm);
    sub.updatedAt = nowMs();
    if (urlChanged) {
      sub.needsSeed = true;
      sub.lastCheck = null;
      sub.meta = {};
      this.cache.delete(sub.id);
      this.log('info', `追番「${sub.name}」地址已变更，下次检查只记录现有条目`);
    }
    if (input && input.resetSeen) {
      sub.seen = {};
      sub.needsSeed = false;
      const cleared = this.clearSubDedupe(sub);
      this.cache.delete(sub.id);
      if (cleared) this.log('info', `追番「${sub.name}」已清空已见，${cleared} 条下载记录不再参与去重`);
    }
    this.store.save();
    if (urlChanged) this.refreshSubMeta(sub.id).catch(() => { /* 失败时保留错误信息 */ });
    return this.publicSub(sub);
  }

  deleteSub(id: string) {
    const sub = this.findSub(id);
    this.data.subs = this.data.subs.filter((s) => s.id !== id);
    for (const key of Array.from(this.coverCache.keys())) {
      if (key.startsWith(`${sub.id}|`)) this.coverCache.delete(key);
    }
    this.cache.delete(id);
    this.queue = this.queue.filter((job) => !job.sub || job.sub.id !== id);
    this.store.save();
    this.log('info', `已删除追番「${sub.name}」`);
  }

  resetSub(id: string, opts?: { allowRedownload?: boolean }) {
    const sub = this.findSub(id);
    const options = opts || {};
    const count = Object.keys(sub.seen || {}).length;
    sub.seen = {};
    sub.needsSeed = false;
    sub.updatedAt = nowMs();
    // 默认同时让历史下载记录退出去重：qB 里删掉任务后，清空已见应该能重新下载
    const cleared = options.allowRedownload === false ? 0 : this.clearSubDedupe(sub);
    this.cache.delete(sub.id);
    this.store.save();
    this.log('info', `已重置追番「${sub.name}」的 ${count} 条历史记录${cleared ? `，${cleared} 条下载记录不再参与去重` : ''}`);
    return { ...this.publicSub(sub), clearedRecords: cleared };
  }

  /** 补下当前 RSS 中已存在的匹配条目（会重置已见与去重，再立即检查下载） */
  async downloadExisting(id: string) {
    const sub = this.findSub(id);
    if (this.checking.has(sub.id)) {
      throw httpError(409, '该追番正在检查中，请稍候', 'ALREADY_CHECKING');
    }
    this.resetSub(sub.id);
    const result = await this.checkSub(sub, { download: true });
    this.log('info', `补下现有匹配「${sub.name}」：下载 ${result.downloaded}，失败 ${result.failed}`);
    return result;
  }

  toggleSub(id: string, enabled: boolean) {
    const sub = this.findSub(id);
    sub.enabled = !!enabled;
    sub.updatedAt = nowMs();
    this.store.save();
    return this.publicSub(sub);
  }

  // ---------- 预览 ----------

  annotateItems(items: FeedItem[], filters: ReturnType<typeof compileFilters>, sub: Subscription | null, downloadedKeys: ReadonlySet<string | undefined> | null) {
    const skippedKeys = new Set(sub?.skippedItemKeys);
    return items.map((item) => {
      const m = matchTitle(item.title, filters);
      const guess = guessEpisode(item.title);
      return {
        ...item,
        matched: m.matched,
        reason: m.reason,
        downloadable: !!item.torrentUrl,
        seen: sub ? !!sub.seen[item.key] : false,
        skipped: skippedKeys.has(item.key),
        downloaded: downloadedKeys ? downloadedKeys.has(item.key) : false,
        episode: guess ? guess.episode : null,
        episodeLabel: guess ? guess.label : '',
        episodeKind: guess ? guess.kind : '',
      };
    });
  }

  downloadedKeys(subId: string) {
    const set = new Set<string | undefined>();
    for (const d of this.data.downloads) {
      if (d.subId === subId && d.dedupe !== false && (d.status === 'ok' || d.status === 'duplicate')) set.add(d.itemKey);
    }
    return set;
  }

  /** 该追番的历史下载记录不再参与去重（qB 里已经删掉任务时可以这样重新下载） */
  clearSubDedupe(sub: Subscription) {
    let cleared = 0;
    for (const d of this.data.downloads) {
      if (d.subId === sub.id && d.dedupe !== false) {
        d.dedupe = false;
        cleared++;
      }
    }
    return cleared;
  }

  async previewInput(input: Input) {
    const { url } = this.resolveUrl(input);
    const filters = compileFilters(
      input && input.include,
      input && input.exclude,
      input && input.ignoreCase !== false,
    );
    const feed = await fetchFeed(url, { proxy: proxyFor('rss', this.data.proxy) });
    const annotated = this.annotateItems(feed.items, filters, null, null);
    const matched = annotated.filter((it) => it.matched).length;
    return {
      url: feed.finalUrl || url,
      feedTitle: feed.title,
      fetchedAt: feed.fetchedAt,
      total: annotated.length,
      matched,
      truncated: annotated.length > MAX_PREVIEW_ITEMS,
      items: annotated.slice(0, MAX_PREVIEW_ITEMS),
    };
  }

  async previewSub(id: string) {
    const sub = this.findSub(id);
    const filters = compileFilters(sub.include, sub.exclude, sub.ignoreCase);
    const feed = await fetchFeed(sub.url || '', { proxy: proxyFor('rss', this.data.proxy) });
    const annotated = this.annotateItems(feed.items, filters, sub, this.downloadedKeys(sub.id));
    const newCount = annotated.filter((it) => !it.seen).length;
    this.cache.set(sub.id, { at: nowMs(), feedTitle: feed.title, items: annotated });
    return {
      sub: this.publicSub(sub),
      url: feed.finalUrl || sub.url,
      feedTitle: feed.title,
      fetchedAt: feed.fetchedAt,
      total: annotated.length,
      matched: annotated.filter((it) => it.matched).length,
      newCount,
      truncated: annotated.length > MAX_PREVIEW_ITEMS,
      items: annotated.slice(0, MAX_PREVIEW_ITEMS),
    };
  }

  getCachedItems(id: string) {
    this.findSub(id);
    const cached = this.cache.get(id);
    if (!cached) return { cached: false, at: 0, feedTitle: '', items: [] };
    return {
      cached: true,
      at: cached.at,
      feedTitle: cached.feedTitle,
      items: cached.items.slice(0, MAX_PREVIEW_ITEMS),
      total: cached.items.length,
      truncated: cached.items.length > MAX_PREVIEW_ITEMS,
    };
  }

  // ---------- 检查 / 下载 ----------

  async checkSub(sub: Subscription, opts?: CheckOptions) {
    const options = opts || {};
    if (this.checking.has(sub.id)) {
      throw httpError(409, '该追番正在检查中，请稍候', 'ALREADY_CHECKING');
    }
    this.queue = this.queue.filter((job) => !job.sub || job.sub.id !== sub.id);
    this.checking.add(sub.id);
    const startedAt = nowMs();

    try {
      const filters = compileFilters(sub.include, sub.exclude, sub.ignoreCase);
      const feed = await fetchFeed(sub.url || '', { timeout: 25000, proxy: proxyFor('rss', this.data.proxy) });
      const includeExisting = options.includeExisting === true && options.download !== false;
      const seedOnly = !!options.seedOnly || (!includeExisting && !!sub.needsSeed);
      const max = clampNumber(sub.maxPerCheck, 1, 50, 5);
      const now = nowMs();

      const newItems = feed.items.filter((item) => !sub.seen[item.key]);
      const submittedUrls = includeExisting
        ? new Set(this.data.downloads.filter((record) => this.blocksSubmission(record, now)).map((record) => record.torrentUrl))
        : null;
      const annotated = this.annotateItems(feed.items, filters, sub, includeExisting ? this.downloadedKeys(sub.id) : null);
      const matches = annotated.filter((item) => item.matched && item.downloadable);
      const pending = matches.filter((item) => !item.skipped
        && (includeExisting ? !item.downloaded && !submittedUrls?.has(item.torrentUrl) : !item.seen));
      const targets = seedOnly || options.download === false ? [] : pending.slice(0, max);
      const pendingKeys = new Set(pending.map((item) => item.key));

      // 下载前先真实探测 qB 是否可用：不可用就不标记 seen，下一轮自动重试，避免漏掉新番
      if (targets.length) {
        try {
          await this.qb().ping();
        } catch (error) {
          const e = error as EngineError;
          throw httpError(502, `qBittorrent 不可用，本次未标记条目：${e.message}`, 'QB_UNAVAILABLE');
        }
      }

      // 初始化记录全部条目。正常检查把待提交项留给本次或后续检查。
      for (const item of newItems) {
        if (seedOnly || !pendingKeys.has(item.key)) sub.seen[item.key] = now;
      }

      let downloaded = 0;
      let duplicates = 0;
      let failed = 0;
      for (const item of targets) {
        const record = await this.downloadItem(sub, item);
        sub.seen[item.key] = nowMs();
        if (record?.status === 'ok') {
          downloaded++;
        } else if (record?.status === 'duplicate') {
          downloaded++;
          duplicates++;
        } else {
          failed++;
        }
      }

      if (seedOnly || includeExisting) sub.needsSeed = false;

      sub.lastCheck = {
        at: nowMs(),
        ok: true,
        feedTitle: feed.title,
        total: feed.items.length,
        newCount: newItems.length,
        downloaded,
        duplicates,
        failed,
        seedOnly,
        error: '',
        durationMs: nowMs() - startedAt,
      };
      sub.lastRunAt = sub.lastCheck.at;
      sub.updatedAt = nowMs();
      this.store.pruneSeen(sub);

      const downloadedSet = this.downloadedKeys(sub.id);
      const finalItems = annotated.map((it) => ({
        ...it,
        seen: !!sub.seen[it.key],
        downloaded: downloadedSet.has(it.key),
      }));
      this.cache.set(sub.id, { at: nowMs(), feedTitle: feed.title, items: finalItems });
      this.store.scheduleSave();

      // 番组封面/元数据缺失或超过 7 天时后台刷新，不阻塞本次检查
      if (!sub.meta || !sub.meta.cover || nowMs() - (Number(sub.meta.fetchedAt) || 0) > 7 * 86400000) {
        this.refreshSubMeta(sub.id).catch(() => { /* 已写入 meta.error */ });
      }

      if (seedOnly) {
        this.log('info', `「${sub.name}」已记录 ${newItems.length} 条现有条目（不下载），之后只处理新增`);
      } else {
        this.log('info', `「${sub.name}」检查完成：共 ${feed.items.length} 条，新增 ${newItems.length}，提交 ${downloaded - duplicates}${duplicates ? `，重复 ${duplicates}` : ''}${failed ? `，失败 ${failed}` : ''}`);
      }

      return {
        subId: sub.id,
        feedTitle: feed.title,
        at: sub.lastCheck.at,
        total: feed.items.length,
        newCount: newItems.length,
        matchedCount: matches.length,
        skippedCount: matches.filter((item) => item.skipped).length,
        downloaded,
        duplicates,
        failed,
        seedOnly,
        durationMs: sub.lastCheck.durationMs,
        truncated: finalItems.length > MAX_PREVIEW_ITEMS,
        items: finalItems.slice(0, MAX_PREVIEW_ITEMS),
      };
    } catch (error) {
      const e = error as EngineError;
      sub.lastCheck = {
        at: nowMs(),
        ok: false,
        feedTitle: '',
        newCount: 0,
        downloaded: 0,
        failed: 0,
        error: e.message,
        durationMs: nowMs() - startedAt,
      };
      sub.lastRunAt = sub.lastCheck.at;
      this.store.scheduleSave();
      this.log('error', `「${sub.name}」检查失败：${e.message}`);
      throw e;
    } finally {
      this.checking.delete(sub.id);
      this.pump();
    }
  }

  duplicateError(hash: string) {
    return httpError(
      409,
      `qBittorrent 中已存在相同种子（infohash ${String(hash).slice(0, 12)}…），已跳过`,
      'QB_DUPLICATE',
    );
  }

  downloadErrorMessage(err: EngineError, target: DownloadTarget) {
    let msg = err && err.message ? err.message : '下载失败';
    const parts = [];
    if (target && target.savePath) parts.push(`保存路径「${target.savePath}」`);
    if (target && target.category) parts.push(`分类「${target.category}」`);
    if (err && err.code === 'QB_REJECTED') {
      msg += ' 应用已先检查过同种子，仍被拒绝时通常是保存路径或分类不可用；';
      if (parts.length) msg += `请确认 ${parts.join('、')} 在 qBittorrent 侧存在且可写。`;
      else msg += '请确认 qBittorrent 的默认保存路径存在且可写。';
      msg += ' 若 qBittorrent 是 Docker 版，请填容器内路径，而不是 NAS 宿主机路径。';
    }
    return truncate(msg, 1000);
  }

  async submitTorrent(target: DownloadTarget) {
    const qb = this.qb();
    const common = {
      savePath: target.savePath || '',
      category: target.category || '',
      tags: target.tags || '',
    };
    const torrentUrl = String(target.torrentUrl || '');
    if (!torrentUrl) throw badRequest('条目没有下载地址', 'EMPTY_TORRENT_URL');
    if (!isMagnet(torrentUrl) && !isHttpUrl(torrentUrl)) {
      throw badRequest('条目的下载地址不是有效的 http/https 或磁力链接', 'BAD_TORRENT_URL');
    }

    if (isMagnet(torrentUrl)) {
      const hash = magnetInfoHash(torrentUrl);
      if (hash && await qb.hasTorrent(hash)) throw this.duplicateError(hash);
      await qb.addTorrent({ urls: torrentUrl, ...common });
      return 'magnet';
    }

    let buffer = null;
    let fetchError = null;
    try {
      let referer = '';
      try { referer = `${new URL(torrentUrl).origin}/`; } catch { /* ignore */ }
      const res = await fetchBuffer(torrentUrl, {
        timeout: 30000,
        maxBytes: 12 * 1024 * 1024,
        proxy: proxyFor('torrents', this.data.proxy),
        headers: {
          'Accept': 'application/x-bittorrent, application/octet-stream, */*',
          ...(referer ? { 'Referer': referer } : {}),
        },
      });
      if (!res.buffer.length) throw new Error('种子文件为空');
      if (isHtmlResponse(res) || looksLikeHtml(res.buffer)) throw new Error('返回的是网页而不是 .torrent 文件');
      buffer = res.buffer;
    } catch (error) {
      const e = error as EngineError;
      fetchError = e;
    }

    if (buffer) {
      // 先校验种子内容，避免把 Cloudflare 页面/半截文件当 .torrent 发给 qB，只得到 Fails.
      const info = parseTorrentInfo(buffer);
      if (!info) {
        this.log('warn', `下载到的种子文件无法解析（${buffer.length} 字节），改为交给 qBittorrent 直接抓取`);
        try {
          await qb.addTorrent({ urls: torrentUrl, ...common });
          return 'url';
        } catch (error) {
          const e2 = error as EngineError;
          throw httpError(
            502,
            `下载到的种子文件无效（${buffer.length} 字节），交给 qBittorrent 直接抓取也失败：${e2.message}`,
            'DOWNLOAD_FAILED',
          );
        }
      }

      this.log('info', `种子解析成功：${buffer.length} 字节，infohash ${info.hash.slice(0, 12)}…`);
      if (await qb.hasTorrent(info.hash)) throw this.duplicateError(info.hash);

      try {
        await qb.addTorrent({
          buffer,
          filename: filenameFromUrl(torrentUrl, 'download.torrent'),
          ...common,
        });
        return 'file';
      } catch (error) {
        let e = error as EngineError;
        if (e.code !== 'QB_REJECTED') throw e;
        if (e.debug) this.log('error', `qB add 调试：${JSON.stringify(e.debug)}`);

        // 旧 SID 可能让 qB 把上传当成异常会话来处理；用同一账号重新登录后重试一次
        if (e.debug && e.debug.hasCookie) {
          try {
            qb.cookie = '';
            qb.loggedIn = false;
            await qb.login();
            this.log('warn', 'qB 文件上传被拒，重新登录后重试一次');
            await qb.addTorrent({
              buffer,
              filename: filenameFromUrl(torrentUrl, 'download.torrent'),
              ...common,
            });
            return 'file';
          } catch (error) {
            const eRetry = error as EngineError;
            if (eRetry.code !== 'QB_REJECTED') throw eRetry;
            e = eRetry;
          }
        }

        this.log('warn', `qB 拒绝 .torrent（${buffer.length} 字节），改用 URL 交给 qBittorrent 重试`);
        try {
          await qb.addTorrent({ urls: torrentUrl, ...common });
          return 'url';
        } catch (error) {
          const e2 = error as EngineError;
          throw httpError(
            502,
            `${e.message}；改用 URL 交给 qBittorrent 也失败：${e2.message}`,
            'QB_REJECTED',
          );
        }
      }
    }

    try {
      await qb.addTorrent({ urls: torrentUrl, ...common });
      return 'url';
    } catch (error) {
      const e2 = error as EngineError;
      throw httpError(
        502,
        `获取种子失败：${fetchError ? fetchError.message : '未知错误'}；交由 qBittorrent 直接下载也失败：${e2.message}`,
        'DOWNLOAD_FAILED',
      );
    }
  }

  blocksSubmission(record: DownloadRecord, now: number) {
    return record.dedupe !== false
      && (record.status === 'ok' || (record.status === 'pending' && now - Number(record.createdAt || 0) < 10 * 60000));
  }

  async downloadItem(sub: Subscription, item: FeedItem, opts?: { force?: boolean }) {
    const options = opts || {};
    if (!item || !item.torrentUrl) {
      return { status: 'failed', error: '该条目没有种子链接' };
    }
    const ts = nowMs();
    const existing = !options.force && this.data.downloads.some(
      (record) => record.torrentUrl === item.torrentUrl && this.blocksSubmission(record, ts),
    );
    if (existing) {
      return { status: 'duplicate', error: '相同地址已提交过，已跳过' };
    }

    const record = {
      id: uid('d_'),
      subId: sub.id,
      subName: sub.name,
      itemKey: item.key,
      title: item.title,
      torrentUrl: item.torrentUrl,
      savePath: sub.savePath || '',
      category: sub.category || '',
      tags: sub.tags || '',
      mode: '',
      status: 'pending',
      error: '',
      dedupe: true,
      force: !!options.force,
      createdAt: ts,
      updatedAt: ts,
    };
    this.data.downloads.unshift(record);
    if (this.data.downloads.length > MAX_DOWNLOADS) this.data.downloads.length = MAX_DOWNLOADS;
    this.store.scheduleSave();

    try {
      if (sub.libraryId && !sub.savePath) {
        const library = getLibrary(this.data.paths, sub.libraryId);
        record.savePath = resolveSubscriptionDownload(library, sub);
      } else if (/\$\{/.test(record.savePath)) {
        record.savePath = resolveDownloadDirectory(record.savePath, { name: sub.name, seriesName: sub.seriesName, season: sub.librarySeason });
      }
      const mode = await this.submitTorrent({
        torrentUrl: item.torrentUrl,
        savePath: record.savePath,
        category: sub.category,
        tags: sub.tags,
      });
      record.status = 'ok';
      record.mode = mode;
      record.error = '';
      record.updatedAt = nowMs();
      sub.totalDownloads = (sub.totalDownloads || 0) + 1;
      sub.lastDownloadAt = record.updatedAt;
      this.log('info', `已提交下载「${item.title}」（${mode}）`);
      this.store.scheduleSave();
      return record;
    } catch (error) {
      const e = error as EngineError;
      if (e.code === 'QB_DUPLICATE') {
        record.status = 'duplicate';
        record.mode = isMagnet(item.torrentUrl) ? 'magnet' : 'file';
        record.error = e.message;
        record.updatedAt = nowMs();
        this.log('info', `跳过重复种子「${item.title}」：${e.message}`);
        this.store.scheduleSave();
        return record;
      }
      record.status = 'failed';
      record.error = this.downloadErrorMessage(e, sub);
      record.updatedAt = nowMs();
      this.log('error', `下载失败「${item.title}」：${record.error}`);
      this.store.scheduleSave();
      return record;
    }
  }

  async findSubItem(sub: Subscription, key: unknown) {
    if (!key) throw badRequest('缺少条目 key', 'EMPTY_KEY');
    const cached = this.cache.get(sub.id);
    let item = cached ? cached.items.find((it) => it.key === key) : null;
    if (!item) {
      const filters = compileFilters(sub.include, sub.exclude, sub.ignoreCase);
      const feed = await fetchFeed(sub.url || '', { proxy: proxyFor('rss', this.data.proxy) });
      const annotated = this.annotateItems(feed.items, filters, sub, this.downloadedKeys(sub.id));
      this.cache.set(sub.id, { at: nowMs(), feedTitle: feed.title, items: annotated });
      item = annotated.find((it) => it.key === key);
    }
    if (!item) throw httpError(404, '追番中找不到该条目，请重新预览', 'ITEM_NOT_FOUND');
    return item;
  }

  async setSubItemSkipped(sub: Subscription, key: unknown, skipped: unknown) {
    if (typeof key !== 'string' || !key || typeof skipped !== 'boolean') throw badRequest('请选择要更新的条目和跳过状态');
    const item = await this.findSubItem(sub, key);
    if (!item.torrentUrl) throw badRequest('该条目没有种子链接', 'NO_TORRENT');
    if (this.checking.has(sub.id)) throw httpError(409, '该追番正在检查中，请稍候', 'ALREADY_CHECKING');
    const keys = new Set(sub.skippedItemKeys);
    if (skipped) {
      keys.add(key);
    } else if (keys.delete(key) && !this.downloadedKeys(sub.id).has(key)) {
      delete sub.seen[key];
    }
    sub.skippedItemKeys = [...keys];
    sub.updatedAt = nowMs();
    const seen = !!sub.seen[key];
    const cached = this.cache.get(sub.id)?.items.find((entry) => entry.key === key);
    if (cached) Object.assign(cached, { skipped, seen });
    this.store.save();
    return { key, skipped, seen };
  }

  async downloadFromSub(subId: string, key: unknown, opts?: { force?: boolean }) {
    const sub = this.findSub(subId);
    const item = await this.findSubItem(sub, key);
    if (!item.torrentUrl) throw badRequest('该条目没有种子链接，无法下载', 'NO_TORRENT');
    if (sub.skippedItemKeys.includes(item.key)) throw httpError(409, '该条目已跳过，请先恢复下载', 'ITEM_SKIPPED');

    sub.seen[item.key] = nowMs();
    const record = await this.downloadItem(sub, item, { force: !!(opts && opts.force) });
    item.seen = true;
    item.downloaded = record.status === 'ok' || record.status === 'duplicate';
    this.store.scheduleSave();
    return record;
  }

  /** 某条下载记录不再参与去重（qB 里删掉任务后可重新下载） */
  allowRedownload(recordId: string) {
    const record = this.data.downloads.find((d) => d.id === recordId);
    if (!record) throw httpError(404, '下载记录不存在', 'DOWNLOAD_NOT_FOUND');
    record.dedupe = false;
    record.updatedAt = nowMs();
    const sub = this.data.subs.find((s) => s.id === record.subId);
    if (sub && record.itemKey) delete sub.seen[record.itemKey];
    this.store.save();
    this.log('info', `已允许重新下载「${truncate(record.title, 60)}」`);
    return { ok: true, record };
  }

  async retryDownload(id: string) {
    const record = this.data.downloads.find((d) => d.id === id);
    if (!record) throw httpError(404, '下载记录不存在', 'DOWNLOAD_NOT_FOUND');
    if (record.status === 'pending') throw httpError(409, '该记录正在提交中', 'ALREADY_PENDING');
    const subscription = this.data.subs.find((sub) => sub.id === record.subId);
    if (record.itemKey !== undefined && subscription?.skippedItemKeys.includes(record.itemKey)) throw httpError(409, '该条目已跳过，请先恢复下载', 'ITEM_SKIPPED');
    const duplicate = this.data.downloads.find(
      (d) => d.id !== record.id && d.torrentUrl === record.torrentUrl && d.status === 'ok' && d.dedupe !== false,
    );
    if (duplicate) {
      throw httpError(409, '相同地址已有一条成功记录，无需重试', 'DUPLICATE');
    }
    record.status = 'pending';
    record.error = '';
    record.updatedAt = nowMs();
    this.store.scheduleSave();
    try {
      const mode = await this.submitTorrent({
        torrentUrl: record.torrentUrl,
        savePath: record.savePath,
        category: record.category,
        tags: record.tags,
      });
      record.status = 'ok';
      record.mode = mode;
      record.updatedAt = nowMs();
      const sub = this.data.subs.find((s) => s.id === record.subId);
      if (sub) {
        sub.totalDownloads = (sub.totalDownloads || 0) + 1;
        sub.lastDownloadAt = record.updatedAt;
      }
      this.log('info', `重试成功「${record.title}」`);
      this.store.scheduleSave();
      return record;
    } catch (error) {
      const e = error as EngineError;
      if (e.code === 'QB_DUPLICATE') {
        record.status = 'duplicate';
        record.error = e.message;
        record.updatedAt = nowMs();
        this.log('info', `跳过重复种子「${record.title}」：${e.message}`);
        this.store.scheduleSave();
        return record;
      }
      record.status = 'failed';
      record.error = this.downloadErrorMessage(e, record);
      record.updatedAt = nowMs();
      this.log('error', `重试失败「${record.title}」：${record.error}`);
      this.store.scheduleSave();
      return record;
    }
  }

  clearDownloads() {
    const count = this.data.downloads.length;
    this.data.downloads = [];
    this.store.save();
    this.log('info', `已清空 ${count} 条下载记录（追番去重记录不受影响）`);
    return { cleared: count };
  }

  // ---------- 调度 ----------

  isDue(sub: Subscription) {
    return sub.enabled !== false && nowMs() >= this.nextCheckAt(sub);
  }

  enqueue(sub: Subscription, opts?: CheckOptions) {
    if (!sub || this.checking.has(sub.id)) return false;
    if (this.queue.some((job) => job.sub && job.sub.id === sub.id)) return false;
    this.queue.push({ sub, opts: opts || {} });
    this.pump();
    return true;
  }

  pump() {
    while (this.checking.size < this.maxConcurrent && this.queue.length) {
      const job = this.queue.shift();
      if (!job || !job.sub || this.checking.has(job.sub.id)) continue;
      this.checkSub(job.sub, job.opts).catch(() => { /* 已在 lastCheck 中记录 */ });
    }
  }

  checkAll() {
    const enabled = this.data.subs.filter((s) => s.enabled !== false);
    let started = 0;
    for (const sub of enabled) {
      if (this.enqueue(sub, { download: true })) started++;
    }
    return { started, total: enabled.length, queued: this.queue.length, checking: this.checking.size };
  }

  tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      if (!this.data.qb.baseUrl) return;
      const due = this.data.subs
        .filter((sub) => this.isDue(sub) && !this.checking.has(sub.id))
        .sort((a, b) => this.nextCheckAt(a) - this.nextCheckAt(b))
        .slice(0, 3);
      for (const sub of due) this.enqueue(sub, { download: true });
    } finally {
      this.ticking = false;
    }
  }

  start() {
    if (this.timer) return;
    this.timer = setInterval(() => {
      try { this.tick(); } catch (error) {
        this.log('error', `调度器异常：${(error as Error).message}`);
      }
    }, 15000);
    // 补番硬链接巡检：只扫等着链接的记录，下载完成后自动执行
    this.hardlinkTimer = setInterval(() => {
      try { this.extras.hardlinkTick(); } catch { /* ignore */ }
    }, 30000);
    this.initialCheck = setTimeout(() => {
      try { this.tick(); } catch { /* ignore */ }
    }, 5000);
    this.initialHardlink = setTimeout(() => {
      try { this.extras.hardlinkTick(); } catch { /* ignore */ }
    }, 8000);
    this.log('info', '自动检查调度器已启动（每 15 秒扫描一次到期追番，每 30 秒巡检补番硬链接）');
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    if (this.hardlinkTimer) clearInterval(this.hardlinkTimer);
    clearTimeout(this.initialCheck);
    clearTimeout(this.initialHardlink);
    this.initialCheck = undefined;
    this.initialHardlink = undefined;
    this.timer = null;
    this.hardlinkTimer = null;
  }

  // ---------- 状态 / 统计 ----------

  stats() {
    const today = todayStart();
    const downloads = this.data.downloads;
    const okDownloads = downloads.filter((d) => d.status === 'ok');
    return {
      subs: this.data.subs.length,
      enabled: this.data.subs.filter((s) => s.enabled !== false).length,
      due: this.data.subs.filter((s) => this.isDue(s)).length,
      downloadsToday: okDownloads.filter((d) => Number(d.createdAt) >= today).length,
      downloadsTotal: okDownloads.length,
      failed: downloads.filter((d) => d.status === 'failed').length,
      pending: downloads.filter((d) => d.status === 'pending').length,
      checking: this.checking.size,
      queued: this.queue.length,
      bases: this.data.bases.length,
      paths: this.data.paths.length,
    };
  }

  /* ============================================================
   * 站点搜索 / 补番
   * ============================================================ */

  pickSearchBase(baseId: unknown) {
    const id = String(baseId || '');
    let base = null;
    if (id) base = this.data.bases.find((b) => b.id === id) || null;
    else base = this.data.bases.find((b) => /mikan/i.test(b.url)) || this.data.bases[0] || null;
    if (!base) throw badRequest('站点不存在，请重新选择站点', 'NO_BASE');
    let host = '';
    try { host = new URL(base.url).hostname.toLowerCase(); } catch { /* ignore */ }
    const isLocal = host === '127.0.0.1' || host === 'localhost' || host === '::1';
    if (!/mikan/.test(host) && !isLocal) {
      throw badRequest(`「${base.name}」暂不支持在线搜索（目前支持 Mikan 系站点），请手动填写追番路径`, 'SEARCH_UNSUPPORTED');
    }
    return base;
  }

  async fetchEpisodeInfo(baseUrl: string, hash: string) {
    const pageUrl = `${String(baseUrl).replace(/\/+$/, '')}/Home/Episode/${hash}`;
    const cached = this.episodeCache.get(pageUrl);
    if (cached && nowMs() - cached.at < 10 * 60000) return cached.data;
    return this.dedupe(this.episodePending, pageUrl, async () => {
      const res = await this.searchFetch(pageUrl, () => fetchBuffer(pageUrl, {
        timeout: 15000,
        deadline: SEARCH_EPISODE_DEADLINE,
        maxBytes: 2 * 1024 * 1024,
        headers: { 'Accept': 'text/html,application/xhtml+xml,*/*' },
        proxy: proxyFor('metadata', this.data.proxy),
      }));
      const data = parseEpisodePage(res.buffer.toString('utf8'), res.url || pageUrl);
      this.episodeCache.set(pageUrl, { at: nowMs(), data });
      if (this.episodeCache.size > 200) this.episodeCache.delete(this.episodeCache.keys().next().value!);
      return data;
    });
  }

  /** 站点级并发闸门：一次搜索的单集页 / 主页 / RSS 共用同一个队列 */
  searchLimiterFor(url: string, homesOnly = false) {
    let origin = '';
    try {
      origin = new URL(url).origin;
    } catch {
      origin = String(url);
    }
    // 每站最多四个慢主页，给新搜索和单集请求留出两个并发位置。
    if (homesOnly) origin = `home:${origin}`;
    let limiter = this.searchLimiters.get(origin);
    if (!limiter) {
      limiter = createLimiter(homesOnly ? SEARCH_MAX_INFLIGHT - 2 : SEARCH_MAX_INFLIGHT);
      this.searchLimiters.set(origin, limiter);
    }
    return limiter;
  }

  /** 在 host 级闸门内排队抓取（priority='high' 用于卡住整体进度的请求） */
  searchFetch<T>(url: string, run: () => Promise<T>, priority?: 'high' | 'normal') {
    return this.searchLimiterFor(url).run(run, { priority: priority === 'high' ? 'high' : 'normal' });
  }

  /** 简单的 in-flight 去重：同 key 的并发请求共享同一个 Promise */
  dedupe<T>(map: Map<string, Promise<T>>, key: string, factory: () => Promise<T>) {
    const existing = map.get(key);
    if (existing) return existing;
    const promise = Promise.resolve().then(factory).finally(() => {
      if (map.get(key) === promise) map.delete(key);
    });
    map.set(key, promise);
    return promise;
  }

  /** 某个字幕组的 RSS 里实际有多少集（比主页最近列表更准确） */
  async fetchSubgroupRss(baseUrl: string, bangumiId: string, subgroupId: string) {
    const url = rssUrlFor(baseUrl, bangumiId, subgroupId);
    const cached = this.subgroupCache.get(url);
    if (cached && nowMs() - cached.at < 15 * 60000) return cached.data;
    return this.dedupe(this.subgroupPending, url, () => this.fetchSubgroupRssOnce(url));
  }

  async fetchSubgroupRssOnce(url: string) {
    const feed = await this.searchFetch(url, async () => {
      const expires = nowMs() + SEARCH_RSS_DEADLINE;
      const proxy = proxyFor('search', this.data.proxy);
      const resources = await fetchGroupResources(url, { deadline: SEARCH_RSS_DEADLINE, proxy }).catch(() => null);
      if (resources) return resources;
      const deadline = expires - nowMs();
      if (deadline <= 0) throw httpError(504, '字幕组资源请求超时', 'TIMEOUT');
      return fetchFeed(url, { timeout: 20000, deadline, proxy });
    });
    const episodes = new Set<number>();
    const sizeEntries = [];
    let specials = 0;
    for (const it of feed.items || []) {
      const info = classifySizeItem(it.title);
      const guess = info.guess;
      sizeEntries.push({
        size: Number(it.size) || parseSizeText(it.description),
        kind: info.kind,
        label: info.label,
      });
      if (!guess) continue;
      if (guess.kind === 'range') {
        for (let n = guess.from; n <= guess.to && n - guess.from < 500; n++) episodes.add(n);
      } else if (guess.kind === 'single' && guess.episode) {
        episodes.add(guess.episode);
      } else {
        specials++;
      }
    }
    const data = {
      url,
      items: (feed.items || []).length,
      episodes: Array.from(episodes).sort((a, b) => a - b),
      // 同一集可能有多个版本（简/繁、不同分辨率），优先按识别出的不同集数计数
      count: episodes.size || (feed.items || []).length,
      specials,
      title: feed.title || '',
      ...sizeStats(sizeEntries),
    };
    this.subgroupCache.set(url, { at: nowMs(), data });
    if (this.subgroupCache.size > 200) this.subgroupCache.delete(this.subgroupCache.keys().next().value!);
    return data;
  }

  async fetchHomeMetaFor(homeUrl: string) {
    const cached = this.homeMetaCache.get(homeUrl);
    if (cached && nowMs() - cached.at < 10 * 60000) return cached.data;
    return this.dedupe(this.homePending, homeUrl, async () => {
      const expires = nowMs() + SEARCH_HOME_DEADLINE;
      const fetchHome = () => {
        const remaining = expires - nowMs();
        if (remaining <= 0) throw httpError(504, '番剧详情页排队超时', 'TIMEOUT');
        return fetchHomeMeta(homeUrl, {
          timeout: remaining,
          deadline: remaining,
          maxBytes: 6 * 1024 * 1024,
          proxy: proxyFor('metadata', this.data.proxy),
        });
      };
      const data = await this.searchLimiterFor(homeUrl, true).run(() => this.searchFetch(homeUrl, fetchHome, 'high'));
      this.homeMetaCache.set(homeUrl, { at: nowMs(), data });
      if (this.homeMetaCache.size > 100) this.homeMetaCache.delete(this.homeMetaCache.keys().next().value!);
      return data;
    });
  }

  /** 站点搜索页里的番剧列表。RSS/Search 只有「最近有更新」的条目，
   *  早就完结的作品不会出现，所以搜索以这个页面补齐。 */
  async fetchSearchWorks(baseUrl: string, q: string) {
    const url = `${String(baseUrl).replace(/\/+$/, '')}/Home/Search?searchStr=${encodeURIComponent(q)}`;
    const cached = this.searchWorksCache.get(url);
    if (cached && nowMs() - cached.at < 5 * 60000) return cached.data;
    // core / full 或两个用户搜同一个词时只发一次请求（搜索页很重，重复抓取会拖慢站点）
    return this.dedupe(this.worksPending, url, async () => {
      const res = await this.searchFetch(url, () => fetchBuffer(url, {
        timeout: 20000,
        deadline: SEARCH_WORKS_DEADLINE,
        maxBytes: 8 * 1024 * 1024,
        headers: { 'Accept': 'text/html,application/xhtml+xml,*/*' },
        proxy: proxyFor('search', this.data.proxy),
      }), 'high');
      const data = parseMikanSearch(res.buffer.toString('utf8'), res.url || baseUrl);
      this.searchWorksCache.set(url, { at: nowMs(), data });
      if (this.searchWorksCache.size > 60) this.searchWorksCache.delete(this.searchWorksCache.keys().next().value!);
      return data;
    });
  }

  /** 站点搜索 RSS：core / full 两次请求共用同一份结果；快速失败时重试一次 */
  async fetchSearchFeed(url: string): Promise<SearchFeed> {
    const cached = this.searchFeedCache.get(url);
    if (cached && nowMs() - cached.at < 5 * 60000) return cached.data;
    let feed: SearchFeed | null = null;
    let lastError = null;
    const started = nowMs();
    for (let attempt = 0; attempt < 2 && !feed; attempt++) {
      try {
        feed = await this.searchFetch(
          url,
          async () => {
            const proxy = proxyFor('search', this.data.proxy);
            const expires = nowMs() + SEARCH_FEED_DEADLINE;
            const result = await fetchMikanSearch(url, { deadline: SEARCH_FEED_DEADLINE, proxy }).catch(() => null);
            if (result) return result;
            const deadline = expires - nowMs();
            if (deadline <= 0) throw httpError(504, '蜜柑搜索超时', 'TIMEOUT');
            return fetchFeed(url, { timeout: 20000, deadline, proxy });
          },
          'high',
        );
      } catch (error) {
        const e = error as EngineError;
        lastError = e;
        const retryable = e && (e.code === 'NETWORK' || e.code === 'TIMEOUT');
        // 只有「很快就失败」才值得重试：站点整体很慢时再等一轮只会让首屏更久
        if (!retryable || nowMs() - started > 4000) break;
      }
    }
    if (!feed) throw lastError || httpError(502, '站点搜索失败', 'SEARCH_FAILED');
    const data = { title: feed.title || '', items: feed.items || [] };
    this.searchFeedCache.set(url, { at: nowMs(), data });
    if (this.searchFeedCache.size > 40) this.searchFeedCache.delete(this.searchFeedCache.keys().next().value!);
    return data;
  }

  /**
   * 一次搜索对应一个 job：`core` 先返回已到达的页面结果，
   * `enrichSearch()` 再补慢主页与字幕组 RSS（体积 / 精确集数）。core 与 full 两次请求共享同一批抓取，
   * 不会把同样的页面抓两遍。
   */
  searchJobFor(base: Base, q: string, limit: number, phase: 'core' | 'full') {
    const key = `${base.id}|${q.toLowerCase()}|${limit}`;
    const now = nowMs();
    for (const [k, job] of this.searchJobs) {
      if (now - job.at > SEARCH_JOB_TTL) this.searchJobs.delete(k);
    }
    const existing = this.searchJobs.get(key);
    // full 接续当前结果；用户重新发起 core 时，即使上次 full 未送达也能补页。
    if (existing && !(phase === 'core' && existing.data?.partial)) return existing;

    const job: SearchJob = {
      key,
      at: now,
      t0: now,
      base,
      query: q,
      timings: {},
      data: null,
      groups: [],
      enriched: false,
      enrichPromise: null,
    };
    job.core = this.runSearchCore(job, base, q, limit);
    job.core.catch(() => {
      if (this.searchJobs.get(key) === job) this.searchJobs.delete(key);
    });
    this.searchJobs.set(key, job);
    if (this.searchJobs.size > 40) {
      for (const k of this.searchJobs.keys()) {
        if (k !== key) {
          this.searchJobs.delete(k);
          break;
        }
      }
    }
    return job;
  }

  /** 第一阶段结果：番剧 / 发布组 / 集数（来自番组主页），体积先给主页大小 */
  searchCoreView(job: SearchJob) {
    return {
      ...job.data,
      // 命中已经补全过的缓存时直接按完成返回，客户端就不必再请求 full
      enriched: !!job.enriched,
      pending: !job.enriched,
      phase: 'core',
      homePending: job.groups.some((g) => !!g.pendingHome),
      timings: { ...job.timings, total: nowMs() - job.t0 },
    };
  }

  /** 第二阶段结果：字幕组 RSS 校正过后的精确集数与体积 */
  searchFullView(job: SearchJob) {
    return {
      ...job.data,
      enriched: job.enriched,
      pending: false,
      phase: 'full',
      timings: { ...job.timings, total: nowMs() - job.t0 },
    };
  }

  async enrichSearch(job: SearchJob) {
    await job.core;
    if (!job.enriched) {
      if (!job.enrichPromise) {
        job.enrichPromise = this.runSearchEnrich(job);
        job.enrichPromise.catch(() => {});
      }
      await job.enrichPromise;
    }
    return this.searchFullView(job);
  }

  async runSearchEnrich(job: SearchJob) {
    const started = nowMs();
    job.timings.rssPartial = false;
    const data = job.data;
    if (!data) throw new Error('搜索结果尚未就绪');
    let rssStarted: number | undefined;
    const hasSlowHome = job.groups.some((g) => g.pendingHome);
    const work = Promise.all(job.groups.map(async (g) => {
      if (g.pendingHome && g.build) {
        const home = await withTimeout(g.pendingHome, SEARCH_HOME_DEADLINE, null);
        job.timings.homeEnrich = nowMs() - started;
        if (home) {
          const updated = g.build(home);
          Object.assign(g.result, updated.result);
          g.merged = updated.merged;
          g.resourcesLoaded = completeResources.has(home);
        } else {
          job.timings.homeIncomplete = true;
          data.partial = true;
        }
        delete g.pendingHome;
        delete g.build;
      }
      rssStarted ??= nowMs();
      if (!g.resourcesLoaded) await this.enrichGroupRss(job, g);
    }));
    work.catch(() => {});
    const deadline = hasSlowHome ? started + SEARCH_HOME_DEADLINE + SEARCH_SLOW_RSS_BUDGET : job.t0 + SEARCH_BUDGET;
    await raceBudget(work, deadline, () => { job.timings.rssPartial = true; });
    job.timings.enrich = nowMs() - started;
    job.timings.rss = rssStarted ? nowMs() - rssStarted : 0;
    job.enriched = !job.timings.rssPartial;
    job.at = nowMs();
    // 保留已经成功的单页缓存，但下次同词搜索必须能重新请求缺失的页面。
    if ((data.partial || !job.enriched) && this.searchJobs.get(job.key) === job) {
      this.searchJobs.delete(job.key);
    }
    const suffix = job.timings.rssPartial ? '（部分字幕组统计未完成，先返回主页大小）' : '';
    this.log('info', `搜索「${job.query}」补全详情和统计：${job.timings.enrich}ms${suffix}`);
  }

  /** 每个番剧组：用字幕组 RSS 校正集数与体积（最多 10 个发布组，请求由站点闸门排队） */
  async enrichGroupRss(job: SearchJob, g: Group) {
    const candidates = g.merged
      .slice()
      .sort((a, b) => (b.matched - a.matched) || (b.episodeCount - a.episodeCount))
      .slice(0, 10);
    await Promise.all(candidates.map(async (s) => {
      try {
        applySubgroupRss(s, await this.fetchSubgroupRss(job.base.url, g.bangumiId, s.id));
      } catch {
        job.timings.rssPartial = true;
        s.countSource = s.countSource || 'home';
      }
    }));
    g.merged.sort(compareSubgroup);
    g.result.subgroups = g.merged.slice(0, 40);
  }

  /** 优先使用资源搜索自带的番组和字幕组编号，旧站点从 RSS 和单集页补齐。 */
  async runSearchCore(job: SearchJob, base: Base, q: string, limit: number) {
    const tFeed = nowMs();
    const searchUrl = `${String(base.url).replace(/\/+$/, '')}/RSS/Search?searchStr=${encodeURIComponent(q)}`;
    // 一边拿「最近有更新的单集」，一边拿「这次一共搜到几部作品」：
    // 后者是搜索页，老作品在里面，但 RSS 里没有。
    // 提前挂一个 catch：core 若在收到 works 之前就返回，残留的 rejection 也不会冒出来。
    const worksTask = this.fetchSearchWorks(base.url, q);
    worksTask.catch(() => {});
    // RSS 超时时仍可用并行搜索页找到番剧；两个来源均无结果时保留原始错误。
    let feedError;
    const feed = await this.fetchSearchFeed(searchUrl).catch((err) => {
      if (err.code !== 'TIMEOUT' && err.code !== 'NETWORK') throw err;
      feedError = err;
      job.timings.feedIncomplete = true;
      return { items: [] };
    });
    job.timings.feed = nowMs() - tFeed;

    const episodes = [];
    const seen = new Set<string>();
    for (const it of feed.items || []) {
      const link = String(it.link || '');
      const enclosure = String(it.enclosure || '');
      const hash = (/\/Home\/Episode\/([0-9a-f]{40})/i.exec(link) || [])[1]
        || (/\/Download\/\d+\/([0-9a-f]{40})\.torrent/i.exec(enclosure) || [])[1]
        || (/btih:([0-9a-f]{40})/i.exec(enclosure) || [])[1];
      if (!hash || seen.has(hash)) continue;
      seen.add(hash);
      episodes.push({ hash, title: String(it.title || ''), torrentUrl: enclosure, info: it.info });
      if (episodes.length >= limit) break;
    }
    // 注意：RSS 为空不代表「没搜到」——老作品只在搜索页里，
    // 要等下面合并完搜索页的结果再判断（见 !groups.size 那段）。
    job.timings.episodeCount = episodes.length;

    // 单集页只需要番组 id：拿到就立刻并行拉主页，不再等所有单集页结束
    const details: (Partial<ReturnType<typeof parseEpisodePage>> & { subgroupName?: string })[] = [];
    const homeTasks = new Map<string, Promise<HomeMeta | null>>();
    const ensureHome = (bangumiId: string) => {
      if (!homeTasks.has(bangumiId)) {
        const task = this.fetchHomeMetaFor(homeUrlFor(base.url, bangumiId)).catch(() => null);
        homeTasks.set(bangumiId, task);
      }
      return homeTasks.get(bangumiId)!;
    };

    const tEpisodes = nowMs();
    // 单集页总预算 + 整体预算取小：站点慢的时候宁可少统计几条，也不要让首屏等十几秒
    const episodeBudget = Math.min(tEpisodes + SEARCH_EPISODE_BUDGET, job.t0 + SEARCH_CORE_BUDGET);
    let pageFailures = 0;
    // 请求本身由站点级闸门（SEARCH_MAX_INFLIGHT）限流，这里一次把任务全部排上队
    const tasks = episodes.map(async (ep) => {
      if (nowMs() > episodeBudget) {
        job.timings.episodesTruncated = true;
        return;
      }
      try {
        const info = ep.info || await this.fetchEpisodeInfo(base.url, ep.hash);
        details.push({ ...ep, ...info });
        if (info.bangumiId) ensureHome(info.bangumiId);
      } catch {
        pageFailures++;
        details.push({ ...ep, bangumiId: '', subgroupId: '', title: ep.title });
      }
    });
    const pool = Promise.all(tasks);
    pool.catch(() => {});
    await raceBudget(pool, episodeBudget, () => { job.timings.episodesTruncated = true; });
    job.timings.episodes = nowMs() - tEpisodes;
    job.timings.pageFailures = pageFailures;

    const groups = new Map<string, SearchGroup>();
    for (const d of details) {
      if (!d.bangumiId) continue;
      if (!groups.has(d.bangumiId)) {
        groups.set(d.bangumiId, {
          bangumiId: d.bangumiId,
          title: d.title || '',
          cover: d.cover || '',
          homeUrl: d.homeUrl || homeUrlFor(base.url, d.bangumiId),
          subgroups: new Map(),
          hitCount: 0,
        });
      }
      const g = groups.get(d.bangumiId)!;
      g.hitCount++;
      if (!g.title && d.title) g.title = d.title;
      if (!g.cover && d.cover) g.cover = d.cover;
      if (d.subgroupId) {
        const s = g.subgroups.get(d.subgroupId) || { id: d.subgroupId, name: d.subgroupName || '', hitCount: 0, sampleTitle: d.title || '' };
        s.hitCount++;
        g.subgroups.set(d.subgroupId, s);
      }
    }

    // 搜索页在单集处理期间继续跑，到这里再收结果：最多等到它自己的 deadline，
    // 并且不超过「一次搜索」的整体预算。拿不到就先按 RSS 的结果返回；
    // 页面晚到会进缓存，下一次搜索直接用（这次的结果也不会被当作已完成缓存）。
    const worksDeadlineAt = Math.min(job.t0 + SEARCH_WORKS_DEADLINE, job.t0 + SEARCH_CORE_BUDGET);
    const worksWait = Math.max(0, worksDeadlineAt - nowMs());
    const tWorks = nowMs();
    const worksGot = await withTimeout(worksTask, worksWait, null);
    job.timings.works = nowMs() - tWorks;
    job.timings.worksIncomplete = worksGot === null;
    const works = worksGot || [];
    if (feedError && !works.length) throw feedError;
    if (job.timings.worksIncomplete) {
      this.log('warn', `搜索「${q}」：搜索页没能返回（超时或失败），`
        + '本次先按 RSS 结果返回（页面晚到会进缓存，重搜可补全）');
    }

    // 把搜索页里的作品补进结果：早就完结、近期没有更新的作品不会出现在 RSS/Search 里，
    // 只靠单集反推会漏掉它们（例如搜「死神」时只剩当前在播的那一部）
    works.slice(0, 24).forEach((w, index) => {
      const existing = groups.get(w.bangumiId);
      if (existing) {
        if (!existing.title && w.title) existing.title = w.title;
        if (!existing.cover && w.cover) existing.cover = w.cover;
        existing.order = index;
        return;
      }
      groups.set(w.bangumiId, {
        bangumiId: w.bangumiId,
        title: w.title || '',
        cover: w.cover || '',
        homeUrl: homeUrlFor(base.url, w.bangumiId),
        subgroups: new Map(),
        hitCount: 0,
        // 只在搜索页里出现、RSS 里没有近期条目：前端据此不再显示「本次匹配 0 条」
        fromWorks: true,
        order: index,
      });
    });

    // 一条单集页都没抓到（站点超时/被限速）时，别把它当成「没有匹配的番剧」返回
    if (!groups.size) {
      const unfetched = episodes.length - details.length;
      if (job.timings.worksIncomplete) {
        throw httpError(504, '站点搜索页未能加载，请稍后重试', 'SEARCH_TIMEOUT');
      }
      if (pageFailures > 0 || unfetched > 0 || job.timings.episodesTruncated) {
        throw httpError(504, '站点单集页面响应过慢，请稍后重试（搜索未完成）', 'SEARCH_TIMEOUT');
      }
      throw httpError(404, `没有找到与「${q}」匹配的番剧`, 'SEARCH_EMPTY');
    }

    const tHome = nowMs();
    const results = await Promise.all(Array.from(groups.values()).map(async (g) => {
      const task = ensureHome(g.bangumiId);
      const home = await withTimeout(task, SEARCH_HOME_PREVIEW, undefined);
      if (home === null) job.timings.homeIncomplete = true;
      const build = (meta: HomeMeta | null | undefined) => buildSearchGroup(g, meta, base);
      const group: Group = build(home);
      group.resourcesLoaded = !!home && completeResources.has(home);
      if (home === undefined) {
        group.pendingHome = task;
        group.build = build;
      }
      job.groups.push(group);
      return group.result;
    }));
    job.timings.homeWait = nowMs() - tHome;

    // 有近期更新的排在前面，其余按站点搜索结果的顺序
    results.sort((a, b) => b.hitCount - a.hitCount || (a.order - b.order) || a.title.localeCompare(b.title, 'zh'));
    job.data = {
      query: q,
      baseId: base.id,
      baseName: base.name,
      searchedAt: job.t0,
      partial: !!(job.timings.feedIncomplete || job.timings.worksIncomplete
        || job.timings.episodesTruncated || job.timings.pageFailures || job.timings.homeIncomplete),
      totalEpisodes: episodes.length,
      results,
    };
    job.timings.core = nowMs() - job.t0;
    const t = job.timings;
    const worksNote = t.worksIncomplete ? '搜索页未取到，按 RSS 结果返回' : `搜索页 ${works.length} 部`;
    this.log('info', `搜索「${q}」：${results.length} 部番剧 / ${episodes.length} 条单集`
      + `（${worksNote}，feed ${t.feed}ms / 单集 ${t.episodes}ms / 主页等待 ${t.homeWait}ms / 搜索页等待 ${t.works}ms，共 ${t.core}ms）`);
    return job.data;
  }

  /**
   * 在配置好的站点里搜索番剧，返回番剧 + 发布组（字幕组）列表。
   * `phase=core` 短等主页后返回，`phase=full`（默认）再补慢主页和字幕组 RSS 的精确体积。
   */
  async searchBangumi(input: Input) {
    const src = input || {};
    const q = String(src.q || src.query || '').trim();
    if (!q) throw badRequest('请输入要搜索的番剧名', 'EMPTY_QUERY');
    if (q.length > 60) throw badRequest('搜索关键词过长', 'QUERY_TOO_LONG');
    const base = this.pickSearchBase(src.baseId);
    const limit = Math.min(24, Math.max(4, Number(src.limit) || 12));
    const phase = src.phase === 'core' ? 'core' : 'full';
    const job = this.searchJobFor(base, q, limit, phase);
    await job.core;
    if (phase === 'core') return this.searchCoreView(job);
    return this.enrichSearch(job);
  }

  isAllowedImageHost(rawUrl: string) {
    let host = '';
    try { host = new URL(rawUrl).hostname.toLowerCase(); } catch { return false; }
    const allowed = new Set(['mikanime.tv', 'mikanani.me', 'mikan.tv', 'bgm.tv', 'lain.bgm.tv', 'bangumi.tv']);
    if (allowed.has(host)) return true;
    if (allowLocalFetch() && (host === '127.0.0.1' || host === 'localhost' || host === '::1')) return true;
    for (const b of this.data.bases) {
      try {
        if (new URL(b.url).hostname.toLowerCase() === host) return true;
      } catch { /* ignore */ }
    }
    return false;
  }

  /** 同源代理远程图片（仅允许配置站点与 Mikan/bgm 域名），用于搜索结果封面 */
  async fetchImage(rawUrl: unknown) {
    const target = String(rawUrl || '').trim();
    if (!/^https?:\/\//i.test(target)) throw badRequest('图片地址无效', 'BAD_IMAGE_URL');
    if (!this.isAllowedImageHost(target)) throw badRequest('该图片域名不在允许列表内', 'IMAGE_HOST_DENIED');
    const cached = this.imageCache.get(target);
    if (cached && nowMs() - cached.at < 6 * 3600000) return cached;
    const res = await fetchBuffer(target, {
      timeout: 20000,
      maxBytes: 8 * 1024 * 1024,
      proxy: proxyFor('images', this.data.proxy),
      headers: { 'Accept': 'image/avif,image/webp,image/apng,image/*,*/*' },
      validateUrl: (u) => {
        if (!this.isAllowedImageHost(u.href)) {
          throw httpError(403, `图片重定向目标不在允许列表内：${u.hostname}`, 'IMAGE_HOST_DENIED');
        }
        return true;
      },
    });
    const contentType = String(res.contentType || '').split(';')[0].trim() || 'image/jpeg';
    if (!/^image\//i.test(contentType)) throw httpError(502, `返回的不是图片（${contentType || '未知类型'}）`, 'BAD_IMAGE');
    const item = { at: nowMs(), buffer: res.buffer, contentType };
    this.imageCache.set(target, item, item.buffer.length);
    return item;
  }

  /** 集数识别小工具：从文件名 / 种子名 / 磁力名猜集数 */
  guessEpisodeTool(text: unknown) {
    const input = String(text == null ? '' : text).trim();
    if (!input) throw badRequest('请输入文件名或种子名称', 'EMPTY_TEXT');
    if (input.length > 400) throw badRequest('文本过长', 'TEXT_TOO_LONG');
    const lines = input.split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 50);
    return {
      results: lines.map((line) => {
        const guess = guessEpisode(line);
        return {
          input: line,
          episode: guess ? guess.episode : null,
          from: guess ? guess.from : null,
          to: guess ? guess.to : null,
          kind: guess ? guess.kind : '',
          label: guess ? guess.label : '未识别',
          source: guess ? guess.source : '',
        };
      }),
    };
  }

  /** 轻量状态指纹：启动时间 + 配置 rev + 并发标志，供 /api/state 协商缓存（304） */
  stateEtag() {
    return `"${this.startedAt}.${this.store.rev}.${this.checking.size}.${this.queue.length}"`;
  }

  /** 只构建下载记录列表（/api/downloads 用，避免拉起整个 state） */
  downloadsPublic(limit?: number) {
    return sortByNewest(this.data.downloads)
      .slice(0, Math.min(1000, Math.max(1, Number(limit) || 200)))
      .map((d) => {
        const guess = guessEpisode(d.title);
        return {
          ...d,
          episode: guess ? guess.episode : null,
          episodeLabel: guess ? guess.label : '',
          episodeKind: guess ? guess.kind : '',
        };
      });
  }

  state() {
    const downloads = this.downloadsPublic(200);
    return {
      app: {
        name: 'anirss',
        version: APP_VERSION,
        startedAt: this.startedAt,
        serverTime: nowMs(),
        dataDir: this.store.dir,
        revision: this.store.rev,
      },
      qb: this.publicQb(),
      proxy: this.publicProxyConfig(),
      hardlink: this.extras.publicHardlinkConfig(),
      bases: this.data.bases.map((b) => ({ ...b })),
      paths: this.data.paths.map((p) => ({ ...p })),
      subs: this.data.subs.map((s) => this.publicSub(s)),
      extras: this.extras.extrasPublic(),
      stats: this.stats(),
      downloads,
      logs: this.data.logs.slice(0, 80),
      checkingIds: Array.from(this.checking),
    };
  }

  /**
   * 导入配置：接受 /api/export 的导出文件，或直接是旧的 config.json。
   * 导入业务配置。qBittorrent 和代理目标一致时沿用本机密码。
   */
  importConfig(payload: ImportConfig & { data?: ImportConfig }) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw badRequest('配置文件内容不是有效的 JSON 对象', 'BAD_IMPORT');
    }
    const src = payload.data && typeof payload.data === 'object' ? payload.data : payload;
    const keys = ['bases', 'paths', 'subs', 'extras', 'qb', 'proxy', 'hardlink'];
    if (!keys.some((k) => src[k] !== undefined)) {
      throw badRequest('配置文件里没有可导入的配置项（站点 / 路径 / 追番 / 补番 / 连接 / 硬链接）', 'EMPTY_IMPORT');
    }

    // 备份中的补番与硬链接配置要经过 Store.normalize 才是完整的内存模型。
    const next: Input & Pick<StoreData, 'qb' | 'proxy'> = { ...this.data };
    const counts: Record<string, number> = {};
    const passwordsCleared = { qb: false, proxy: false };
    if (Array.isArray(src.bases)) { next.bases = src.bases; counts.bases = src.bases.length; }
    if (Array.isArray(src.paths)) { next.paths = src.paths; counts.paths = src.paths.length; }
    if (Array.isArray(src.subs)) { next.subs = src.subs; counts.subs = src.subs.length; }
    if (Array.isArray(src.extras)) { next.extras = src.extras.map((x) => this.extras.portableExtra(x)); counts.extras = src.extras.length; }
    // 下载器和代理分别判断。旧版没有配置标记，按出厂值及测试记录识别。
    const defaults = defaultData();
    const untouched = (key: 'qb' | 'proxy') => Object.entries(defaults[key]).every(([k, v]) => {
      const current = Reflect.get(next[key], k);
      // The unified proxy has a fresh default scopes array on each call.
      // Compare its values, not identity; a locally selected scope still
      // differs from the defaults and must not be replaced by the backup.
      return Array.isArray(v)
        ? Array.isArray(current) && current.length === v.length && v.every((scope, index) => scope === current[index])
        : current === v;
    });
    if (src.qb && typeof src.qb === 'object' && !next.qb.configured && untouched('qb')) {
      const qb = { ...defaults.qb };
      if (src.qb.baseUrl) qb.baseUrl = normalizeBaseUrl(src.qb.baseUrl);
      if (src.qb.username !== undefined) qb.username = String(src.qb.username || '').slice(0, 120);
      qb.skipTlsVerify = !!src.qb.skipTlsVerify;
      if (qb.baseUrl !== next.qb.baseUrl || qb.username !== next.qb.username || qb.skipTlsVerify) {
        next.qb = qb;
        counts.qb = 1;
      }
    }
    if (src.proxy && typeof src.proxy === 'object' && untouched('proxy')) {
      const proxy = normalizeProxy({ ...src.proxy, password: '' }, defaults.proxy);
      if (JSON.stringify(proxy) !== JSON.stringify(defaults.proxy)) {
        next.proxy = proxy;
        counts.proxy = 1;
      }
    }
    if (src.hardlink && typeof src.hardlink === 'object') {
      next.hardlink = this.extras.importedHardlinkConfig(src.hardlink);
      counts.hardlink = 1;
    }

    this.store.save(this.store.normalize(next));
    if (counts.qb) this.pendingQbTest = null;
    if (counts.proxy) setProxy(this.data.proxy);
    // 站点计数以归一化后的配置为准。
    if (src.bases !== undefined) counts.bases = this.data.bases.length;
    this.cache.clear();
    this.coverCache.clear();
    this.imageCache.clear();
    this.homeMetaCache.clear();
    this.searchJobs.clear();
    this.searchFeedCache.clear();
    if (counts.qb) this.resetQb();
    this.log('info', `已导入配置：站点 ${counts.bases || 0}、路径 ${counts.paths || 0}、追番 ${counts.subs || 0}、补番 ${counts.extras || 0}`);
    return {
      ok: true,
      imported: counts,
      passwordsCleared,
      totals: {
        bases: this.data.bases.length,
        paths: this.data.paths.length,
        subs: this.data.subs.length,
        extras: this.data.extras.length,
      },
      note: '',
    };
  }

  exportConfig() {
    return {
      app: 'anirss',
      version: APP_VERSION,
      exportedAt: new Date().toISOString(),
      note: '站点为应用内置，不包含在导出中；出于安全考虑，不包含 qBittorrent 与代理的密码，导入时会保留本机已保存的密码。',
      qb: {
        baseUrl: this.data.qb.baseUrl,
        username: this.data.qb.username,
        skipTlsVerify: !!this.data.qb.skipTlsVerify,
      },
      proxy: this.publicProxyConfig(),
      hardlink: this.extras.publicHardlinkConfig(),
      paths: this.data.paths,
      subs: this.data.subs,
      extras: this.data.extras.map((x) => this.extras.portableExtra(x)),
    };
  }
}

export = { Engine, qbTargetKey, sameQbTarget, proxyTargetKey, sameProxyTarget };
