import { fetchBuffer, type FetchOptions } from './http';
import { decodeEntities } from './rss';
import util = require('./util');

const { guessEpisode } = util;
type ReleaseKind = 'single' | 'batch' | 'special' | 'unknown';
type SizeEntry = { size: number; kind: ReleaseKind; label?: string };
type SizeStats = ReturnType<typeof sizeStats>;
type EpisodeStats = SizeStats & {
  rows: number;
  titles: number;
  episodes: number[];
  batch: boolean;
  specials: number;
};
type Subgroup = { id: string; name: string; rssUrl: string };
type HomeGroup = Subgroup & Omit<EpisodeStats, 'rows' | 'titles'> & {
  episodeRows: number;
  episodeCount: number;
};

// 仅用于当前进程中的搜索补全，不写入订阅元数据。
export const completeResources = new WeakSet<HomeMeta>();

export interface HomeMeta {
  homeUrl: string;
  bangumiId: string;
  cover: string;
  title: string;
  bgmUrl: string;
  bgmId: string;
  airWeekday: string;
  episodes: string;
  startDate: string;
  officialSite: string;
  subgroups: HomeGroup[];
  fetchedAt: number;
  sourceUrl?: string;
}

/** 从 Mikan 追番地址推导番组主页，例如 /RSS/Bangumi?bangumiId=4059 -> /Home/Bangumi/4059 */
function deriveHomeUrl(subUrl: string) {
  let u;
  try {
    u = new URL(String(subUrl || ''));
  } catch {
    return '';
  }
  const homeMatch = /^\/Home\/Bangumi\/(\d+)\/?$/i.exec(u.pathname);
  if (homeMatch) return `${u.origin}/Home/Bangumi/${homeMatch[1]}`;
  if (!/\/RSS\/Bangumi/i.test(u.pathname)) return '';
  const id = u.searchParams.get('bangumiId');
  if (!id || !/^\d+$/.test(id)) return '';
  return `${u.origin}/Home/Bangumi/${id}`;
}

function stripTags(input: unknown) {
  return String(input == null ? '' : input)
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ');
}

function cleanText(input: unknown) {
  return decodeEntities(stripTags(input))
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function absoluteUrl(base: string, href: string) {
  try {
    return new URL(String(href), base).href;
  } catch {
    return String(href || '');
  }
}

/** 把追番源标题整理成适合做追番名称的短标题 */
function cleanFeedTitle(title: unknown) {
  let s = String(title || '').replace(/\s+/g, ' ').trim();
  s = s.replace(/^(?:Mikan(?:\s*Project)?|蜜柑计划)\s*[-–—|·:]\s*/i, '');
  s = s.replace(/\s*[-–—|·]\s*(?:RSS|Feed)\s*$/i, '');
  return s.trim().slice(0, 80);
}

/** 从 Mikan 页面提取番剧封面（.bangumi-poster 背景图或 og:image） */
function extractPoster(text: string, baseUrl: string) {
  const poster = /class=["'][^"']*bangumi-poster[^"']*["'][^>]*style=["]([^"]*)["]/i.exec(text)
    || /class=["'][^"']*bangumi-poster[^"']*["'][^>]*style=[']([^']*)[']/i.exec(text)
    || /style=["]([^"]*)["][^>]*class=["'][^"']*bangumi-poster/i.exec(text)
    || /style=[']([^']*)['][^>]*class=["'][^"']*bangumi-poster/i.exec(text);
  if (poster) {
    const m = /background-image\s*:\s*url\(\s*(['"]?)([^'")]+)\1\s*\)/i.exec(poster[1]);
    if (m && m[2]) return absoluteUrl(baseUrl, decodeEntities(m[2].trim()));
  }
  const og = /<meta[^>]+(?:property|name)=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(text)
    || /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["']/i.exec(text);
  if (og && og[1]) return absoluteUrl(baseUrl, decodeEntities(og[1].trim()));
  return '';
}

function rssUrlFor(baseUrl: string, bangumiId: string, subgroupId: string) {
  try {
    const origin = new URL(baseUrl).origin;
    return `${origin}/RSS/Bangumi?bangumiId=${bangumiId}&subgroupid=${subgroupId}`;
  } catch {
    return '';
  }
}

function homeUrlFor(baseUrl: string, bangumiId: string) {
  try {
    return `${new URL(baseUrl).origin}/Home/Bangumi/${bangumiId}`;
  } catch {
    return '';
  }
}

const SIZE_POWERS: Record<string, number | undefined> = { '': 0, K: 1, M: 2, G: 3, T: 4, P: 5 };
const BATCH_TITLE_RE = /(?:合集|全集|全\s*\d+\s*[集话話]|BDBOX|BD\s*BOX|Blu-?ray\s*BOX|COMPLETE\s*BOX)/i;

/** 把「48.5 GB」「466.82 MB」这类人类可读大小换算成字节；无法识别返回 0 */
function parseSizeText(input: unknown) {
  const m = /(\d+(?:[.,]\d+)*)\s*([KMGTP]?)i?B(?![A-Za-z])/i.exec(String(input == null ? '' : input));
  if (!m) return 0;
  const value = Number(String(m[1]).replace(/,/g, ''));
  const power = SIZE_POWERS[String(m[2] || '').toUpperCase()];
  if (!Number.isFinite(value) || value <= 0 || power === undefined) return 0;
  return Math.round(value * Math.pow(1024, power));
}

/**
 * 判断一条发布标题是单集、合集还是特别篇。
 * 合集既包括「01-12」这种范围标题，也包括「合集 / 全集 / BDBOX」这类关键词。
 */
function classifySizeItem(title: unknown): { kind: ReleaseKind; label: string; guess: ReturnType<typeof guessEpisode> } {
  const text = String(title == null ? '' : title);
  const guess = guessEpisode(text);
  if (guess && guess.kind === 'range') return { kind: 'batch', label: guess.label, guess };
  if (guess && guess.kind === 'single') return { kind: 'single', label: guess.label, guess };
  if (guess && guess.kind === 'special') return { kind: 'special', label: guess.label, guess };
  if (BATCH_TITLE_RE.test(text)) return { kind: 'batch', label: '合集', guess: guess || null };
  return { kind: 'unknown', label: '', guess: guess || null };
}

/**
 * 汇总一组条目的体积：单集取最小/最大，合集取最大的一份作为「合计大小」。
 * entries: [{ size, kind, label }]
 */
function sizeStats(entries: SizeEntry[]) {
  const list = Array.isArray(entries) ? entries : [];
  let sizeMin = 0;
  let sizeMax = 0;
  let sizeCount = 0;
  let batchSize = 0;
  let batchLabel = '';
  let batchCount = 0;
  for (const item of list) {
    const size = Number(item && item.size) || 0;
    if (size <= 0) continue;
    if (item.kind === 'single') {
      if (!sizeCount || size < sizeMin) sizeMin = size;
      if (size > sizeMax) sizeMax = size;
      sizeCount++;
    } else if (item.kind === 'batch') {
      batchCount++;
      if (size > batchSize) {
        batchSize = size;
        batchLabel = item.label || '';
      }
    }
  }
  return { sizeMin, sizeMax, sizeCount, batchSize, batchLabel, batchCount };
}

/** 解析番组主页的「字幕组列表」：id -> 名称 */
function parseSubgroups(html: string, homeUrl: string, bangumiId: string) {
  const text = String(html || '');
  const re = /class=["'][^"']*subgroup-text[^"']*["'][^>]*id=["'](\d+)["']([\s\S]*?)(?=class=["'][^"']*subgroup-text|$)/gi;
  const out: Subgroup[] = [];
  const seen = new Set<string>();
  let m;
  while ((m = re.exec(text))) {
    const id = m[1];
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const body = m[2];
    const nameMatch = /<a[^>]+href=["'][^"']*\/Home\/PublishGroup\/\d+[^"']*["'][^>]*>([\s\S]*?)<\/a>/i.exec(body)
      || /<a[^>]+href=["'][^"']*\/RSS\/Bangumi[^"']*["'][^>]*>([\s\S]*?)<\/a>/i.exec(body);
    // 生肉/不明字幕一类站点分组没有发布组链接，名称是 subgroup-text 容器的直属文字。
    // RSS 图标可能完全没有文本，保留旧链接名称优先，再读容器文字，最后才用 ID 兜底。
    const heading = /^[^>]*>([^<]*)/.exec(body);
    const name = (nameMatch ? cleanText(nameMatch[1]) : '') || cleanText(heading?.[1] || '');
    out.push({
      id,
      name: name || `字幕组 ${id}`,
      rssUrl: rssUrlFor(homeUrl, bangumiId, id),
    });
  }
  return out;
}
/** 解析 Mikan 番组主页：封面、标题、bgm.tv 链接、放送信息、官网、字幕组 */
/** 解析番组主页每个字幕组块下的集数表格，得到真实集数（不是搜索结果样本数） */
function summarizeEpisodes(rows: { title: string; size: number }[]): EpisodeStats {
  const episodes = new Set<number>();
  const entries: SizeEntry[] = [];
  let batch = false;
  let specials = 0;
  for (const row of rows) {
    const info = classifySizeItem(row.title);
    const guess = info.guess;
    entries.push({ size: row.size, kind: info.kind, label: info.label });
    if (info.kind === 'batch') {
      batch = true;
      if (guess && guess.kind === 'range') {
        for (let n = guess.from; n <= guess.to && n - guess.from < 500; n++) episodes.add(n);
      }
    } else if (info.kind === 'single') {
      if (guess && guess.episode) episodes.add(guess.episode);
    } else if (info.kind === 'special') {
      specials++;
    }
  }
  return {
    rows: rows.length,
    titles: rows.filter((r) => r.title).length,
    episodes: Array.from(episodes).sort((a, b) => a - b),
    batch,
    specials,
    ...sizeStats(entries),
  };
}

function parseSubgroupEpisodes(html: string) {
  const text = String(html || '');
  const re = /class=["']subgroup-text["'][^>]*id=["'](\d+)["']/g;
  const marks = [];
  let m;
  while ((m = re.exec(text))) marks.push({ id: m[1], idx: m.index });
  const map = new Map<string, EpisodeStats>();
  for (let i = 0; i < marks.length; i++) {
    const end = i + 1 < marks.length ? marks[i + 1].idx : text.length;
    const seg = text.slice(marks[i].idx, end);
    // 按表格行取标题与大小列：<td><input class="js-episode-select" ...></td>
    // <td><a class="magnet-link-wrap">标题</a></td><td>48.5 GB</td>...
    const rows = [];
    const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm;
    while ((rm = rowRe.exec(seg))) {
      const body = rm[1];
      if (!/js-episode-select/i.test(body)) continue;
      const link = /<a\b[^>]*\bmagnet-link-wrap\b[^>]*>([\s\S]*?)<\/a>/i.exec(body);
      const sizeCell = /<td\b[^>]*>\s*([\d.,]+\s*[KMGTP]?i?B)\s*<\/td>/i.exec(body);
      rows.push({
        title: link ? cleanText(link[1]) : '',
        size: sizeCell ? parseSizeText(sizeCell[1]) : 0,
      });
    }
    map.set(marks[i].id, summarizeEpisodes(rows));
  }
  return map;
}

function parseMikanHome(html: string, homeUrl: string) {
  const text = String(html || '');
  const meta: HomeMeta = {
    homeUrl: homeUrl || '',
    bangumiId: (/(\d+)/.exec(String(homeUrl || '').split('/').pop() || '') || [])[1] || '',
    cover: '',
    title: '',
    bgmUrl: '',
    bgmId: '',
    airWeekday: '',
    episodes: '',
    startDate: '',
    officialSite: '',
    subgroups: [],
    fetchedAt: Date.now(),
  };

  meta.cover = extractPoster(text, homeUrl);

  const title = /<p[^>]*class=["'][^"']*bangumi-title[^"']*["'][^>]*>([\s\S]*?)<\/p>/i.exec(text);
  if (title) meta.title = cleanText(title[1]).replace(/\s*RSS\s*$/i, '').trim();
  if (!meta.bangumiId) {
    const bg = /\/Home\/Bangumi\/(\d+)/i.exec(text);
    if (bg) meta.bangumiId = bg[1];
  }

  const bgm = /https?:\/\/(?:bgm\.tv|bangumi\.tv)\/subject\/(\d+)/i.exec(text);
  if (bgm) {
    meta.bgmId = bgm[1];
    meta.bgmUrl = `https://bgm.tv/subject/${bgm[1]}`;
  }

  const info = (label: string) => {
    const re = new RegExp(`class=["'][^"']*bangumi-info[^"']*["'][^>]*>\\s*${label}：([\\s\\S]*?)<\\/p>`, 'i');
    const m = re.exec(text);
    return m ? cleanText(m[1]) : '';
  };
  meta.airWeekday = info('放送日期');
  meta.episodes = info('总集数');
  meta.startDate = info('放送开始');

  const official = /官方网站：[\s\S]{0,240}?href=["']([^"']+)["']/i.exec(text);
  if (official) meta.officialSite = absoluteUrl(homeUrl, decodeEntities(official[1].trim()));

  const episodeMap = parseSubgroupEpisodes(text);
  meta.subgroups = parseSubgroups(text, homeUrl, meta.bangumiId).map((s) => {
    const info = episodeMap.get(String(s.id)) || null;
    // 同一集可能有多个版本（简/繁、不同分辨率），优先用识别出的不同集数
    const count = info ? (info.episodes.length || info.rows) : 0;
    return {
      ...s,
      episodeCount: count,
      episodeRows: info ? info.rows : 0,
      episodes: info ? info.episodes.slice(0, 240) : [],
      batch: !!(info && info.batch),
      specials: info ? info.specials : 0,
      sizeMin: info ? info.sizeMin || 0 : 0,
      sizeMax: info ? info.sizeMax || 0 : 0,
      sizeCount: info ? info.sizeCount || 0 : 0,
      batchSize: info ? info.batchSize || 0 : 0,
      batchLabel: info ? info.batchLabel || '' : '',
      batchCount: info ? info.batchCount || 0 : 0,
    };
  });
  return meta;
}

/** 解析 Mikan 单集页面：所属番剧、字幕组、封面 */
/** 站点搜索页（/Home/Search?searchStr=）→ 番剧列表。
 *  RSS/Search 只返回最近有更新的条目，早就完结的作品根本不会出现；
 *  搜索结果要以这个页面为准，再逐部去主页补发布组。 */
function parseMikanSearch(html: string, baseUrl: string) {
  const text = String(html || '');
  const works = [];
  const seen = new Set<string>();
  const re = /<a[^>]+href=["']([^"']*\/Home\/Bangumi\/(\d+))["'][^>]*>([\s\S]{0,2000}?)<\/a>/gi;
  let m;
  while ((m = re.exec(text))) {
    const bangumiId = m[2];
    if (!bangumiId || seen.has(bangumiId)) continue;
    const body = m[3] || '';
    // 只认搜索结果卡片，排除导航 / 推荐位里的同名链接
    if (!/an-text/.test(body)) continue;
    seen.add(bangumiId);
    const attr = /class=["'][^"']*an-text[^"']*["'][^>]*title=["']([^"']*)["']/i.exec(body);
    const inner = /class=["'][^"']*an-text[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(body);
    const title = cleanText(attr ? attr[1] : (inner ? inner[1] : ''));
    const coverRaw = (/data-src=["']([^"']+)["']/i.exec(body) || [])[1] || '';
    works.push({
      bangumiId,
      title,
      // 去掉 ?width=&height=&format= 之类的缩略图参数，尽量拿原图
      cover: coverRaw ? absoluteUrl(baseUrl, decodeEntities(coverRaw.split('?')[0])) : '',
      homeUrl: absoluteUrl(baseUrl, m[1]),
    });
  }
  return works;
}

function parseEpisodePage(html: string, pageUrl: string) {
  const text = String(html || '');
  const url = String(pageUrl || '');
  const meta = {
    url,
    bangumiId: '',
    subgroupId: '',
    title: '',
    cover: '',
    homeUrl: '',
    rssUrl: '',
  };
  const bg = /\/Home\/Bangumi\/(\d+)/i.exec(text);
  if (bg) meta.bangumiId = bg[1];
  const title = /<p[^>]*class=["'][^"']*bangumi-title[^"']*["'][^>]*>([\s\S]*?)<\/p>/i.exec(text);
  if (title) {
    const a = /<a[^>]*>([\s\S]*?)<\/a>/i.exec(title[1]);
    meta.title = cleanText(a ? a[1] : title[1]).replace(/\s*RSS\s*$/i, '').trim();
  }
  meta.cover = extractPoster(text, url);
  const rss = /\/RSS\/Bangumi\?bangumiId=(\d+)(?:&amp;|&)subgroupid=(\d+)/i.exec(text);
  if (rss) {
    meta.bangumiId = meta.bangumiId || rss[1];
    meta.subgroupId = rss[2];
    meta.rssUrl = rssUrlFor(url, rss[1], rss[2]);
  }
  if (meta.bangumiId) meta.homeUrl = homeUrlFor(url, meta.bangumiId);
  return meta;
}

/** 抓取并解析追番对应的番组元数据；无法推导主页时返回 null */
type MikanOptions = Pick<FetchOptions, 'timeout' | 'deadline' | 'maxBytes' | 'proxy'>;

function supportsMikanApi(url: URL) {
  return ['mikanime.tv', 'mikanani.me', 'mikan.tv'].includes(url.hostname);
}

async function mikanJson(url: URL, options: MikanOptions) {
  const res = await fetchBuffer(url.href, {
    ...options, maxBytes: options.maxBytes || 5 * 1024 * 1024,
    headers: { Accept: 'application/json' },
  });
  return JSON.parse(res.buffer.toString('utf8'));
}

export async function fetchMikanSearch(url: string, options: MikanOptions) {
  const rss = new URL(url);
  if (!supportsMikanApi(rss)) return null;
  const api = new URL('/api/v1/search', rss);
  api.searchParams.set('q', rss.searchParams.get('searchStr') || '');
  api.searchParams.set('pageSize', '100');
  const data = await mikanJson(api, options);
  if (!Array.isArray(data?.items)) return null;
  const items = [];
  for (const row of data.items) {
    const bangumiId = String(row.bangumiId);
    // 未归属资源使用 0 占位，不应创建 /Home/Bangumi/0。
    if (!row.bangumiId || bangumiId === '0') continue;
    const subgroupId = String(row.subtitleGroupId || '').replace(/^0$/, '');
    if (!/^\d+$/.test(bangumiId) || !/^\d*$/.test(subgroupId) || !/^[0-9a-f]{40}$/i.test(row.hash)) return null;
    items.push({
      title: String(row.title || ''), link: rss.origin + '/Home/Episode/' + row.hash,
      info: { bangumiId, subgroupId, title: String(row.bangumiTitle || ''), subgroupName: String(row.subtitleGroupName || '') },
    });
  }
  return { title: '', items };
}

async function fetchGroupResources(url: string, options: MikanOptions) {
  const rss = new URL(url);
  const id = rss.searchParams.get('bangumiId');
  const group = rss.searchParams.get('subgroupid');
  if (!supportsMikanApi(rss) || !id || !group || !/^\d+$/.test(id) || !/^\d+$/.test(group)) return null;
  return fetchResources(rss, id, options, group);
}

async function fetchResources(site: URL, id: string, options: MikanOptions, group?: string) {
  const api = new URL('/api/v1/bangumi/' + id + '/episodes', site);
  if (group) api.searchParams.set('subtitleGroupId', group);
  api.searchParams.set('pageSize', '100');
  const expires = Date.now() + (options.deadline || 5000);
  const items = [];
  const seen = new Set<number>();
  for (let page = 1; page <= 10; page++) {
    api.searchParams.set('page', String(page));
    const deadline = expires - Date.now();
    if (deadline <= 0) throw new Error('蜜柑资源分页超时');
    const data = await mikanJson(api, { ...options, deadline });
    if (!Array.isArray(data?.items) || data.page !== page || typeof data.hasMore !== 'boolean') return null;
    for (const row of data.items) {
      if (String(row.bangumiId) !== id || (group && String(row.subtitleGroupId) !== group)
        || typeof row.title !== 'string' || !Number.isInteger(row.id)) return null;
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      items.push({ groupId: String(row.subtitleGroupId), title: String(row.title), size: parseSizeText(row.size), description: '' });
    }
    if (!data.hasMore) return { title: String(data.items[0]?.bangumiTitle || ''), items };
  }
  return null;
}

function parseMikanDetail(data: Record<string, unknown>, homeUrl: string): HomeMeta {
  const bangumiId = new URL(homeUrl).pathname.split('/').pop()!;
  if (String(data.id) !== bangumiId || typeof data.title !== 'string' || !data.title.trim()
    || !Array.isArray(data.subtitleGroups)) throw new Error('蜜柑番组详情格式错误');
  const bgmId = /^https?:\/\/(?:bgm|bangumi)\.tv\/subject\/(\d+)/i.exec(String(data.bangumiUrl))?.[1] || '';
  const link = (value: unknown) => {
    const url = typeof value === 'string' && value ? absoluteUrl(homeUrl, value) : '';
    return /^https?:\/\//i.test(url) ? url : '';
  };
  return {
    homeUrl, bangumiId, title: data.title.trim(), cover: link(data.coverUrl),
    bgmId, bgmUrl: bgmId ? 'https://bgm.tv/subject/' + bgmId : '',
    officialSite: /^https?:\/\//i.test(String(data.officialHomePage)) ? link(data.officialHomePage) : '', airWeekday: String(data.dayOfWeek || ''),
    startDate: String(data.startDate || '').split('T')[0], episodes: String(data.totalEpisode || ''),
    fetchedAt: Date.now(), sourceUrl: homeUrl,
    subgroups: data.subtitleGroups.map(group => {
      const id = String(group.id);
      if (!/^\d+$/.test(id)) throw new Error('蜜柑字幕组编号错误');
      return {
        id, name: String(group.name || '字幕组 ' + id), rssUrl: rssUrlFor(homeUrl, bangumiId, id),
        episodeRows: Number(group.episodeCount) || 0, episodeCount: 0,
        episodes: [], specials: 0, batch: false, ...sizeStats([]),
      };
    }),
  };
}

async function fetchHomeMeta(homeUrl: string, options: MikanOptions = {}) {
  const home = new URL(homeUrl);
  const id = /^\/Home\/Bangumi\/(\d+)$/i.exec(home.pathname)?.[1];
  const expires = Date.now() + (options.deadline || options.timeout || 20000);
  if (id && supportsMikanApi(home)) {
    try {
      const data = await mikanJson(new URL('/api/v1/bangumi/' + id, home), { ...options, deadline: expires - Date.now() });
      const meta = parseMikanDetail(data, homeUrl);
      if (!meta.subgroups.length) return meta;
      // 一次分页遍历覆盖所有字幕组，避免只统计搜索补全阶段的前十组。
      const resources = await fetchResources(home, id, { ...options, deadline: Math.max(1, expires - Date.now()) });
      if (!resources) throw new Error('蜜柑资源列表不完整');
      const byGroup = new Map<string, typeof resources.items>();
      for (const row of resources.items) {
        const rows = byGroup.get(row.groupId) || [];
        rows.push(row);
        byGroup.set(row.groupId, rows);
      }
      for (const group of meta.subgroups) {
        const rows = byGroup.get(group.id) || [];
        if (!rows.length && group.episodeRows) throw new Error('蜜柑字幕组资源缺失');
        const { rows: count, episodes, ...stats } = summarizeEpisodes(rows);
        Object.assign(group, {
          batch: stats.batch, specials: stats.specials, sizeMin: stats.sizeMin, sizeMax: stats.sizeMax,
          sizeCount: stats.sizeCount, batchSize: stats.batchSize, batchLabel: stats.batchLabel, batchCount: stats.batchCount,
          episodeRows: count, episodeCount: episodes.length || count, episodes: episodes.slice(0, 240),
        });
      }
      completeResources.add(meta);
      return meta;
    } catch (error) {
      if (Date.now() >= expires) throw error;
    }
  }
  const res = await fetchBuffer(homeUrl, {
    ...options, timeout: options.timeout || 20000, deadline: Math.max(1, expires - Date.now()),
    maxBytes: options.maxBytes || 5 * 1024 * 1024,
    headers: { 'Accept': 'text/html,application/xhtml+xml,*/*' },
  });
  const meta = parseMikanHome(res.buffer.toString('utf8'), res.url || homeUrl);
  meta.sourceUrl = res.url || homeUrl;
  return meta;
}

async function fetchSubMeta(subUrl: string, opts?: MikanOptions) {
  const homeUrl = deriveHomeUrl(subUrl);
  return homeUrl ? fetchHomeMeta(homeUrl, opts) : null;
}

export {
  deriveHomeUrl, parseMikanHome, parseMikanSearch, parseEpisodePage, parseSubgroups, parseSubgroupEpisodes,
  parseSizeText, classifySizeItem, sizeStats,
  fetchGroupResources, fetchHomeMeta, parseMikanDetail, fetchSubMeta, cleanText, cleanFeedTitle, rssUrlFor, homeUrlFor,
};
