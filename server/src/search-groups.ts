import { rssUrlFor, type HomeMeta, type sizeStats } from './meta';
import util = require('./util');

const { episodeRanges } = util;

type Sizes = ReturnType<typeof sizeStats>;
export type RssStats = Sizes & { episodes: number[]; count: number; items: number; specials: number };

export interface SearchGroup {
  bangumiId: string;
  title: string;
  cover: string;
  homeUrl: string;
  hitCount: number;
  order?: number;
  fromWorks?: boolean;
  subgroups: Map<string, { id: string; name: string; hitCount: number; sampleTitle: string }>;
}

interface ReleaseGroup extends Sizes {
  id: string;
  name: string;
  matched: number;
  sampleTitle: string;
  episodeCount: number;
  episodeText: string;
  batch: boolean;
  specials: number;
  exact: boolean;
  rssUrl: string;
  countSource?: 'rss' | 'home';
  rssItems?: number;
}

/** 搜索结果排序：集数多的在前，其次是本次命中数，最后按字幕组 id */
export function compareSubgroup(a: ReleaseGroup, b: ReleaseGroup) {
  return (b.episodeCount - a.episodeCount) || (b.matched - a.matched) || Number(a.id) - Number(b.id);
}

export function buildSearchGroup(g: SearchGroup, home: HomeMeta | null | undefined, base: { url: string }) {
  const homeSubs = (home && home.subgroups) || [];
  const byId = new Map(homeSubs.map((s) => [String(s.id), s]));
  const merged: ReleaseGroup[] = [];
  for (const s of g.subgroups.values()) {
    const full = byId.get(String(s.id)) || null;
    merged.push({
      id: s.id,
      name: (full && full.name) || s.name || `字幕组 ${s.id}`,
      matched: s.hitCount,
      sampleTitle: s.sampleTitle,
      episodeCount: full ? full.episodeCount : 0,
      episodeText: full ? episodeRanges(full.episodes) : '',
      batch: !!(full && full.batch),
      specials: full ? full.specials : 0,
      exact: !!full,
      ...sizeFields(full),
      rssUrl: rssUrlFor(base.url, g.bangumiId, s.id),
    });
  }
  for (const s of homeSubs) {
    if (g.subgroups.has(String(s.id))) continue;
    merged.push({
      id: String(s.id),
      name: s.name,
      matched: 0,
      sampleTitle: '',
      episodeCount: s.episodeCount,
      episodeText: episodeRanges(s.episodes),
      batch: !!s.batch,
      specials: s.specials || 0,
      exact: true,
      ...sizeFields(s),
      rssUrl: rssUrlFor(base.url, g.bangumiId, s.id),
    });
  }
  merged.sort(compareSubgroup);

  const result = {
    bangumiId: g.bangumiId,
    title: (home && home.title) || g.title,
    cover: (home && home.cover) || g.cover,
    homeUrl: g.homeUrl,
    airWeekday: (home && home.airWeekday) || '',
    episodes: (home && home.episodes) || '',
    episodeTotal: Number(String((home && home.episodes) || '').replace(/[^\d]/g, ''))
      || merged.reduce((max, s) => Math.max(max, s.episodeCount || 0), 0),
    bgmUrl: (home && home.bgmUrl) || '',
    matched: g.hitCount,
    hitCount: g.hitCount,
    fromWorks: !!g.fromWorks,
    order: g.order || 0,
    subgroups: merged.slice(0, 40),
  };
  return { bangumiId: g.bangumiId, merged, result };
}

/** 把字幕组 RSS 的统计结果合并进搜索结果项（体积优先取种子真实长度） */
export function applySubgroupRss(s: ReleaseGroup, rss: RssStats) {
  if (rss.count > s.episodeCount) {
    s.episodeCount = rss.count;
    s.episodeText = episodeRanges(rss.episodes);
    s.countSource = 'rss';
  } else if (rss.episodes.length) {
    s.countSource = 'rss';
  }
  s.rssItems = rss.items;
  s.specials = Math.max(s.specials || 0, rss.specials || 0);
  if (rss.sizeCount > 0 && rss.sizeCount >= (s.sizeCount || 0)) {
    s.sizeMin = rss.sizeMin;
    s.sizeMax = rss.sizeMax;
    s.sizeCount = rss.sizeCount;
  }
  if (rss.batchSize > 0 && rss.batchSize >= (s.batchSize || 0)) {
    s.batchSize = rss.batchSize;
    s.batchLabel = rss.batchLabel;
    s.batchCount = rss.batchCount;
    s.batch = true;
  }
  return s;
}

/** 搜索结果里字幕组的体积字段（单集范围 + 合集合计） */
function sizeFields(src: Sizes | null) {
  return {
    sizeMin: Number(src && src.sizeMin) || 0,
    sizeMax: Number(src && src.sizeMax) || 0,
    sizeCount: Number(src && src.sizeCount) || 0,
    batchSize: Number(src && src.batchSize) || 0,
    batchLabel: String((src && src.batchLabel) || '').slice(0, 40),
    batchCount: Number(src && src.batchCount) || 0,
  };
}
