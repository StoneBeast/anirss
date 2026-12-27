import fs = require('fs');
import path = require('path');
import util = require('./util');
import proxy = require('./proxy');
import { fetchBuffer } from './http';
import archive = require('./archive');
import { parseTorrentInfo, magnetInfoHash } from './bencode';
import * as hardlink from './hardlink';
import { getLibrary, libraryName, libraryImportTemplate, resolveLibraryPath, resolveExtraDownloadDirectory } from './library-paths';
import type qb = require('./qb');
import type { Store } from './store';
import type { Extra, ExtraLink, StoreData } from './store-model';

const { uid, nowMs, httpError, badRequest, filenameFromUrl, truncate, guessEpisode } = util;
const { proxyFor } = proxy;
const { extractArchive, archiveKind, MAX_TOTAL_BYTES } = archive;

type Input = Record<string, unknown>;
type Config = StoreData['hardlink'];
type Added = { name: string; size: number };
type Skipped = { name: string; reason: string };
type Torrent = Record<string, unknown>;
type TorrentFile = NonNullable<Parameters<typeof hardlink.runHardlink>[0]['files']>[number];
type Download = ReturnType<typeof downloadOptions>;
type Submission = Download & { hash: string; name: string } & (
  | { source: 'file'; fileName: string; buffer: Buffer; magnet?: never }
  | { source: 'magnet'; magnet: string; fileName?: never; buffer?: never }
);
interface Services {
  qb: () => Pick<InstanceType<typeof qb.QBClient>, 'hasTorrent' | 'addTorrent' | 'torrentsInfo' | 'torrentsFiles' | 'deleteTorrents'>;
  log: (level: 'info' | 'error', message: string) => void;
}

function requestedSubtitleLabel(input: Input) {
  if (input?.label == null) return undefined;
  const value = String(input?.label ?? '').trim();
  if (value && !hardlink.subtitleLabel(value)) throw badRequest('字幕标识最多 64 个字符，请用单个点分隔各段，避免路径符号', 'BAD_SUBTITLE_LABEL');
  return value;
}

/** 把名称变成可用于路径的一段（与前端同名逻辑保持一致） */
function sanitizeShareName(name: unknown) {
  return String(name == null ? '' : name)
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/[\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .trim()
    .slice(0, 120);
}

function clampOffset(v: unknown) {
  return Math.max(-999, Math.min(999, Math.trunc(Number(v) || 0)));
}

function torrentFileName(value: unknown) {
  return String(value || 'file.torrent').replace(/[\\/]+/g, '_').slice(0, 200);
}

function downloadOptions(src: Input) {
  return {
    expandDownloadName: src.expandDownloadName === true,
    useTaskNameFolder: src.useTaskNameFolder === true,
    savePath: String(src.savePath || '').trim(),
    downloadLibraryId: String(src.downloadLibraryId || ''),
    libraryId: String(src.libraryId || ''),
    seriesName: truncate(String(src.seriesName || '').trim(), 160),
    downloadFolder: truncate(String(src.downloadFolder || '').trim(), 160),
    qbDefaultPath: src.qbDefaultPath === true,
    category: String(src.category || '').trim(),
    tags: String(src.tags || '').trim(),
    paused: !!src.paused,
    hardlinkDest: String(src.hardlinkDest || '').trim(),
    season: Number(src.season) || 0,
    hardlinkEnabled: src.hardlinkEnabled !== false,
    rename: !!src.rename,
    offset: clampOffset(src.offset ?? src.videoOffset),
    subOffset: src.subOffset == null || src.subOffset === ''
      ? null
      : clampOffset(src.subOffset),
  };
}

class ExtrasService {
  readonly store: Pick<Store, 'data' | 'dir' | 'save' | 'scheduleSave'>;
  readonly qb: Services['qb'];
  readonly log: Services['log'];
  readonly hardlinkBusy: Set<string>;
  hardlinkTicking: boolean;


  constructor(store: ExtrasService['store'], { qb, log }: Services) {
    this.store = store;
    this.qb = qb;
    this.log = log;
    this.hardlinkBusy = new Set();
    this.hardlinkTicking = false;
  }

  get data() {
    // 导入配置会替换 store.data，补番与引擎都读取当前对象。
    return this.store.data;
  }

  // ---------- 补番硬链接 ----------

  publicHardlinkConfig(): Config {
    const cfg: Partial<Config> = this.data.hardlink || {};
    return {
      mode: cfg.mode === 'mirror' ? 'mirror' : 'season',
      videoExts: String(cfg.videoExts || hardlink.DEFAULT_EXTENSIONS),
      subExts: String(cfg.subExts || hardlink.DEFAULT_SUB_EXTENSIONS),
      excludeDirs: String(cfg.excludeDirs == null ? hardlink.DEFAULT_EXCLUDE_DIRS : cfg.excludeDirs),
      excludeTags: String(cfg.excludeTags == null ? hardlink.DEFAULT_EXCLUDE_TAGS : cfg.excludeTags),
      includeFonts: !!cfg.includeFonts,
      stripRoot: !!cfg.stripRoot,
      renamePattern: String(cfg.renamePattern || '${name} - ${episode2}'),
      defaultDest: String(cfg.defaultDest || ''),
    };
  }

  saveHardlink(input: Input) {
    const src = input || {};
    const cur: Partial<Config> = this.data.hardlink || {};
    let defaultDest = src.defaultDest === undefined ? String(cur.defaultDest || '') : String(src.defaultDest || '').trim();
    if (defaultDest && !path.isAbsolute(defaultDest)) {
      throw badRequest('默认硬链接目录必须是绝对路径（例如 /volume1/media/动画）', 'BAD_HARDLINK_DEST');
    }
    if (defaultDest) defaultDest = path.normalize(defaultDest).replace(/[\\/]+$/, '');
    const mode = src.mode === undefined ? (cur.mode === 'mirror' ? 'mirror' : 'season') : (src.mode === 'mirror' ? 'mirror' : 'season');
    const text = (value: unknown, fallback: unknown, max?: number) => (value === undefined ? String(fallback == null ? '' : fallback) : String(value || '')).trim().slice(0, max || 300);
    let renamePattern = text(src.renamePattern, cur.renamePattern == null ? '${name} - ${episode2}' : cur.renamePattern, 200);
    if (!renamePattern) renamePattern = '${name} - ${episode2}';
    if (!/\$\{?\{?\s*episode2?\s*\}?\}/i.test(renamePattern)) {
      throw badRequest('重命名模板必须包含 ${episode} 或 ${episode2}，否则每集都会重名', 'BAD_RENAME_PATTERN');
    }
    const next: Config = {
      mode,
      videoExts: text(src.videoExts, cur.videoExts == null ? hardlink.DEFAULT_EXTENSIONS : cur.videoExts),
      subExts: text(src.subExts, cur.subExts == null ? hardlink.DEFAULT_SUB_EXTENSIONS : cur.subExts),
      excludeDirs: text(src.excludeDirs, cur.excludeDirs == null ? hardlink.DEFAULT_EXCLUDE_DIRS : cur.excludeDirs, 600),
      excludeTags: text(src.excludeTags, cur.excludeTags == null ? hardlink.DEFAULT_EXCLUDE_TAGS : cur.excludeTags, 600),
      includeFonts: src.includeFonts === undefined ? !!cur.includeFonts : !!src.includeFonts,
      stripRoot: src.stripRoot === undefined ? !!cur.stripRoot : !!src.stripRoot,
      renamePattern,
      defaultDest,
    };
    const before = {
      mode: cur.mode === 'mirror' ? 'mirror' : 'season',
      videoExts: String(cur.videoExts == null ? hardlink.DEFAULT_EXTENSIONS : cur.videoExts),
      subExts: String(cur.subExts == null ? hardlink.DEFAULT_SUB_EXTENSIONS : cur.subExts),
      excludeDirs: String(cur.excludeDirs == null ? hardlink.DEFAULT_EXCLUDE_DIRS : cur.excludeDirs),
      excludeTags: String(cur.excludeTags == null ? hardlink.DEFAULT_EXCLUDE_TAGS : cur.excludeTags),
      includeFonts: !!cur.includeFonts,
      stripRoot: !!cur.stripRoot,
      renamePattern: String(cur.renamePattern || '${name} - ${episode2}'),
      defaultDest: String(cur.defaultDest || ''),
    };
    const changed = JSON.stringify(next) !== JSON.stringify(before);
    this.data.hardlink = next;
    if (changed) {
      this.store.save();
      const label = next.mode === 'mirror' ? '全部文件（保持相对路径）' : '正片+字幕（平铺到季目录）';
      this.log('info', `硬链接设置已保存：${label}，视频 ${next.videoExts || '全部'}，字幕 ${next.subExts || '无'}`);
    }
    return this.publicHardlinkConfig();
  }

  /**
   * 校验并渲染硬链接目标目录。
   * 支持 ${name}（补番名称）、${season}（季），以及媒体库预设里的数字变量：
   * 第 1 个变量 = 名称，第 2 个及以后 = 季。
   */
  resolveHardlinkDest(input: unknown, name: string | undefined, season: number, seriesName?: string) {
    const raw = String(input == null ? '' : input).trim();
    if (!raw) return '';
    const show = sanitizeShareName(name);
    const legacyName = seriesName ? sanitizeShareName(seriesName) : show;
    const seasonText = Number.isFinite(Number(season)) && Number(season) > 0 ? String(Math.trunc(Number(season))) : '';
    let filled = raw
      .replace(/\$?\{\{\s*name\s*\}\}|\$\{\s*name\s*\}/gi, () => show)
      .replace(/\$?\{\{\s*season\s*\}\}|\$\{\s*season\s*\}/gi, () => seasonText);
    // 媒体库预设里的数字变量：${1} / ${{1}} / ${{}}
    let index = 0;
    filled = filled.replace(/\$?\{\{\s*\d*\s*\}\}|\$\{\s*\d+\s*\}/g, () => {
      index += 1;
      return index === 1 ? legacyName : seasonText;
    });
    filled = filled.replace(/\$\{series\}/g, () => {
      const series = libraryName(seriesName || name);
      if (!series) throw badRequest('请填写系列目录名');
      return series;
    });
    if (/\$\{/.test(filled)) {
      throw badRequest('硬链接目录支持 ${series}、${season} 和兼容变量 ${name}', 'BAD_HARDLINK_TEMPLATE');
    }
    if (!path.isAbsolute(filled)) {
      throw badRequest('硬链接目录必须是绝对路径（例如 /volume1/media/动画）', 'BAD_HARDLINK_DEST');
    }
    const dest = path.normalize(filled).replace(/[\\/]+$/, '');
    if (!dest) throw badRequest('硬链接目录无效', 'BAD_HARDLINK_DEST');
    return dest.slice(0, 800);
  }

  /** 检查目录是否可写（用于解释「无法创建目录」并给出真实权限） */
  probeHardlinkPath(input: unknown) {
    const raw = String(input == null ? '' : input).trim();
    if (!raw) throw badRequest('请填写要检查的目录', 'BAD_HARDLINK_PROBE');
    if (!path.isAbsolute(raw)) throw badRequest('目录必须是绝对路径', 'BAD_HARDLINK_DEST');
    return hardlink.probePath(raw);
  }

  importedHardlinkConfig(src: Input) {
    const cur: Partial<Config> = this.data.hardlink || {};
    const pick = (key: keyof Config, fallback: string, max: number) => String(src[key] == null ? (cur[key] == null ? fallback : cur[key]) : src[key]).slice(0, max);
    return {
      mode: (src.mode || cur.mode) === 'mirror' ? 'mirror' : 'season',
      videoExts: pick('videoExts', hardlink.DEFAULT_EXTENSIONS, 300),
      subExts: pick('subExts', hardlink.DEFAULT_SUB_EXTENSIONS, 300),
      excludeDirs: pick('excludeDirs', hardlink.DEFAULT_EXCLUDE_DIRS, 600),
      excludeTags: pick('excludeTags', hardlink.DEFAULT_EXCLUDE_TAGS, 600),
      includeFonts: src.includeFonts === undefined ? !!cur.includeFonts : !!src.includeFonts,
      stripRoot: !!src.stripRoot,
      defaultDest: String(src.defaultDest || '').slice(0, 800),
    };
  }

  // ---------- 外挂字幕库 ----------

  subsDir(extraId: string) {
    // 导入的记录也必须只指向字幕库下的单个任务目录。
    if (!extraId || /[\\/:\0]|[. ]$/.test(extraId)) {
      throw badRequest('补番记录标识无效', 'BAD_EXTRA_ID');
    }
    return path.join(this.store.dir, 'subtitles', extraId);
  }

  /** 字幕库接受哪些文件：硬链接设置里的字幕扩展名 + 常见字体 */
  extraSubAccepted(name: string) {
    const cfg = this.publicHardlinkConfig();
    const subExts = hardlink.parseExtensions(cfg.subExts);
    for (const ext of ['ttf', 'otf', 'ttc', 'otc', 'woff', 'woff2']) subExts.add(ext);
    const base = String(name || '').replace(/\\/g, '/').split('/').pop()!;
    const idx = base.lastIndexOf('.');
    if (idx <= 0 || idx === base.length - 1) return false;
    return subExts.has(base.slice(idx + 1).toLowerCase());
  }

  /**
   * 落一个字幕文件到字幕库（保留压缩包内的目录层级），并同步到补番记录。
   * 相对路径已经过 safeRelPath 清洗，不含 .. 越界段。
   */
  writeExtraSubFile(extra: Extra, relName: string, data: Buffer, label?: string) {
    const rel = hardlink.safeRelPath(relName);
    if (!rel) return null;
    const dir = this.subsDir(extra.id);
    const full = path.join(dir, ...rel.split('/'));
    if (!full.startsWith(dir + path.sep)) return null;
    fs.mkdirSync(path.dirname(full), { recursive: true });
    const existing = extra.subs?.find((s) => s.name === rel);
    // 同名字幕可能已硬链接入库，替换目录项，避免改写媒体库中的文件。
    const output = existing ? path.join(path.dirname(full), uid('.subtitle-')) : full;
    const fd = fs.openSync(output, 'wx', 0o644);
    try {
      try { fs.writeFileSync(fd, data); } finally { fs.closeSync(fd); }
      if (existing) fs.renameSync(output, full);
    } catch (error) {
      try { fs.unlinkSync(output); } catch { /* 保留原始写入错误 */ }
      throw error;
    }
    extra.subs = Array.isArray(extra.subs) ? extra.subs : [];
    const entry = { name: rel, size: data.length, at: nowMs(), label };
    if (existing) Object.assign(existing, entry);
    else extra.subs.push(entry);
    return entry;
  }

  /**
   * 把字幕库里的文件转成硬链接规划用的合成条目：
   * progress=1 视为已完成，abs 指向字幕库真实路径，跨分区时允许复制兜底。
   */
  extraSubFileEntries(extra: Extra) {
    const out = [];
    const dir = this.subsDir(extra.id);
    for (const s of extra.subs || []) {
      const full = path.join(dir, ...String(s.name).split('/'));
      if (!full.startsWith(dir + path.sep)) continue;
      let st = null;
      try { st = fs.statSync(full); } catch { continue; }
      if (!st.isFile()) continue;
      const prefix = s.label && `@${s.label}/`;
      const name = prefix && s.name.startsWith(prefix) ? s.name.slice(prefix.length) : s.name;
      out.push({ name, size: st.size, progress: 1, priority: 1, subtitleLabel: s.label, abs: full, allowCopy: true });
    }
    return out;
  }

  /** 解析/下载到的内容入库：压缩包自动解压，非压缩包按单文件处理 */
  extraSubsBytes(extra: Extra) {
    return (extra.subs || []).reduce((n, s) => n + (Number(s.size) || 0), 0);
  }

  async ingestExtraSubs(extra: Extra, fileName: string, data: Buffer, added: Added[], skipped: Skipped[], customLabel?: string) {
    const name = String(fileName || 'file').replace(/[\\/]+/g, '_').slice(0, 200);
    if (!data || !data.length) {
      skipped.push({ name, reason: '文件为空' });
      return;
    }
    if (data.length > 96 * 1024 * 1024) {
      skipped.push({ name, reason: '超过 96MB 上限' });
      return;
    }
    const store = (relName: string, buf: Buffer) => {
      if (!this.extraSubAccepted(relName)) {
        skipped.push({ name: relName, reason: '不是可识别的字幕/字体扩展名' });
        return false;
      }
      if (this.extraSubsBytes(extra) + buf.length > MAX_TOTAL_BYTES) {
        skipped.push({ name: relName, reason: '字幕库累计超过 256MB，请先删除部分文件' });
        return false;
      }
      const font = /\.(?:ttf|otf|ttc|otc|woff2?)$/i.test(relName);
      const label = font ? undefined : customLabel;
      // 不同组提交同名文件时分别保存，避免覆盖已有硬链接的源文件。
      const storedName = customLabel && !font ? `@${customLabel}/${relName}` : relName;
      if (storedName.length > 400) {
        skipped.push({ name: relName, reason: '字幕路径过长' });
        return false;
      }
      const rel = hardlink.safeRelPath(storedName);
      const existing = extra.subs?.find((s) => s.name === rel);
      if (existing ? existing.label !== label : fs.existsSync(path.join(this.subsDir(extra.id), rel))) {
        skipped.push({ name: relName, reason: '字幕路径已被其他标识占用' });
        return false;
      }
      let storedEntry;
      try {
        storedEntry = this.writeExtraSubFile(extra, storedName, buf, label);
      } catch (error) {
        // 后续条目失败时不会进入 finishExtraSubs，仍须保存已落盘的条目。
        if (added.length) this.store.scheduleSave();
        throw error;
      }
      if (storedEntry) {
        added.push({ name: storedEntry.name, size: storedEntry.size });
        return true;
      }
      return false;
    };
    const kind = archiveKind(name, data);
    if (kind) {
      let entries: { name: string; data: Buffer }[];
      try {
        if (kind === '7z') {
          const seven: typeof import('./seven') = require('./seven');
          entries = await seven.extractSeven(data);
        } else {
          entries = extractArchive(name, data)!.entries;
        }
      } catch (e) {
        skipped.push({ name, reason: (e as Error).message });
        return;
      }
      let stored = 0;
      for (const entry of entries) {
        if (store(entry.name, entry.data)) stored++;
      }
      if (!stored) skipped.push({ name, reason: `压缩包（${kind}）里没有可用的字幕/字体` });
      return;
    }
    if (!this.extraSubAccepted(name)) {
      skipped.push({ name, reason: '不是可识别的字幕/字体扩展名，也不是支持的压缩包（zip/7z/tar）' });
      return;
    }
    store(name, data);
  }

  /** 入库后的公共收尾：保存记录，已完成的补番自动重新硬链接一次 */
  async finishExtraSubs(extra: Extra, added: Added[], skipped: Skipped[]) {
    if (added.length) this.store.scheduleSave();
    let link = null;
    if (added.length && extra.hardlink && extra.hardlink.dest
      && extra.hardlink.enabled !== false && extra.ok) {
      try {
        await this.refreshExtraQb([extra]);
        const progress = Number(extra.qb && extra.qb.progress) || 0;
        if (progress >= 0.9999 && !this.hardlinkBusy.has(extra.id)) {
          const result = await this.linkExtraRecord(extra);
          if (result && !('notReady' in result)) {
            link = {
              ok: !!result.ok, linked: result.linked || 0, copied: result.copied || 0,
              existed: result.existed || 0, conflicts: result.conflicts || 0,
              subs: result.subs || 0, error: result.error || '',
            };
          }
        }
      } catch { /* 链接失败不打断字幕入库，卡片上可手动重跑 */ }
    }
    return { ok: true, added, skipped, link };
  }

  /** 补番页批量上传字幕/压缩包 */
  async addExtraSubsUpload(id: string, input: Input) {
    const extra = this.data.extras.find((e) => e.id === id);
    if (!extra) throw httpError(404, '补番记录不存在', 'EXTRA_NOT_FOUND');
    const files = Array.isArray(input?.files) ? input.files : [];
    if (!files.length) throw badRequest('请选择要上传的字幕文件或压缩包', 'EMPTY_SUBS_UPLOAD');
    if (files.length > 20) throw badRequest('一次最多上传 20 个文件，大包请压缩后上传', 'TOO_MANY_FILES');
    const added: Added[] = [];
    const skipped: Skipped[] = [];
    const label = requestedSubtitleLabel(input);
    for (const f of files.slice(0, 20)) {
      const name = String(f && f.name || 'file');
      let data = null;
      try {
        data = Buffer.from(String(f && f.data || '').replace(/^data:[^,]+,/, ''), 'base64');
      } catch {
        skipped.push({ name, reason: '文件内容不是有效的 base64' });
        continue;
      }
      await this.ingestExtraSubs(extra, name, data, added, skipped, label);
    }
    this.log('info', `补番「${extra.name}」上传字幕：新增 ${added.length} 个${skipped.length ? `，跳过 ${skipped.length} 个` : ''}`);
    return this.finishExtraSubs(extra, added, skipped);
  }

  /** 从链接自动下载字幕（字幕文件或 zip/7z/tar 压缩包） */
  async addExtraSubsFromUrl(id: string, input: Input) {
    const extra = this.data.extras.find((e) => e.id === id);
    if (!extra) throw httpError(404, '补番记录不存在', 'EXTRA_NOT_FOUND');
    const label = requestedSubtitleLabel(input);
    const url = String(input && input.url || '').trim();
    if (!/^https?:\/\//i.test(url)) throw badRequest('请填写 http/https 的字幕下载链接', 'BAD_SUBS_URL');
    const res = await fetchBuffer(url, {
      timeout: 60000,
      maxBytes: 96 * 1024 * 1024,
      proxy: proxyFor('subtitles', this.data.proxy),
      headers: { 'Accept': 'application/zip, application/x-tar, application/octet-stream, text/*, */*' },
    });
    const fileName = filenameFromUrl(res.url || url, 'subs.zip');
    const added: Added[] = [];
    const skipped: Skipped[] = [];
    await this.ingestExtraSubs(extra, fileName, res.buffer, added, skipped, label);
    this.log('info', `补番「${extra.name}」从链接抓取字幕：新增 ${added.length} 个${skipped.length ? `，跳过 ${skipped.length} 个` : ''}`);
    return this.finishExtraSubs(extra, added, skipped);
  }

  /** 删除字幕库文件（单个或全部） */
  removeExtraSubs(id: string, input: Input) {
    const extra = this.data.extras.find((e) => e.id === id);
    if (!extra) throw httpError(404, '补番记录不存在', 'EXTRA_NOT_FOUND');
    const options = input || {};
    const dir = this.subsDir(extra.id);
    if (options.all) {
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
      const count = (extra.subs || []).length;
      extra.subs = [];
      this.store.save();
      this.log('info', `已清空补番「${extra.name}」的字幕库（${count} 个文件）`);
      return { ok: true, removed: count };
    }
    const name = String(options.name || '').replace(/\\/g, '/').trim();
    if (!name) throw badRequest('请指定要删除的字幕文件，或用 all=1 清空', 'EMPTY_SUBS_NAME');
    const full = path.join(dir, ...hardlink.safeRelPath(name).split('/'));
    if (!full.startsWith(dir + path.sep)) throw badRequest('字幕路径无效', 'BAD_SUBS_NAME');
    let removed = 0;
    try {
      if (fs.existsSync(full)) {
        fs.rmSync(full, { force: true });
        removed = 1;
      }
    } catch { /* ignore */ }
    // 顺手清掉空目录
    let parent = path.dirname(full);
    while (parent.startsWith(dir + path.sep) && parent !== dir) {
      try { fs.rmdirSync(parent); } catch { break; }
      parent = path.dirname(parent);
    }
    extra.subs = (extra.subs || []).filter((s) => s.name !== name);
    this.store.save();
    return { ok: true, removed };
  }

  // ---------- 补番记录与下载 ----------

  publicExtra(x: Extra) {
    const e: Partial<Extra> = x || {};
    const guess = guessEpisode(e.name);
    let destResolved = '';
    if (e.hardlink && e.hardlink.dest) {
      try {
        destResolved = this.resolveHardlinkDest(e.hardlink.dest, e.name, e.hardlink.season, e.seriesName);
      } catch {
        destResolved = e.hardlink.dest;
      }
    }
    return {
      id: e.id,
      name: e.name,
      source: e.source,
      magnet: e.source === 'magnet' ? e.magnet : '',
      hash: e.hash,
      fileName: e.fileName,
      savePath: e.savePath,
      libraryId: e.libraryId || '',
      seriesName: e.seriesName || '',
      category: e.category,
      tags: e.tags,
      paused: !!e.paused,
      ok: !!e.ok,
      error: e.error || '',
      createdAt: e.createdAt || 0,
      subs: (e.subs || []).slice(0, 100).map((s) => ({
        name: s.name,
        label: s.label || '',
        size: Number(s.size) || 0,
        at: Number(s.at) || 0,
      })),
      episode: guess ? guess.episode : null,
      episodeLabel: guess ? guess.label : '',
      episodeKind: guess ? guess.kind : '',
      qb: e.qb || null,
      hardlink: e.hardlink
        ? {
          dest: e.hardlink.dest || '',
          layout: e.hardlink.layout || '',
          destResolved,
          lastDest: e.hardlink.lastDest || (e.hardlink.done && !e.hardlink.error
            && (e.hardlink.linked || e.hardlink.existed) ? destResolved : ''),
          season: e.hardlink.season || 0,
          enabled: e.hardlink.enabled !== false,
          rename: !!e.hardlink.rename,
          offset: Number(e.hardlink.offset) || 0,
          subOffset: e.hardlink.subOffset == null ? null : (Number(e.hardlink.subOffset) || 0),
          done: !!e.hardlink.done,
          at: e.hardlink.at || 0,
          files: e.hardlink.files || 0,
          videos: e.hardlink.videos || 0,
          subs: e.hardlink.subs || 0,
          linked: e.hardlink.linked || 0,
          existed: e.hardlink.existed || 0,
          conflicts: e.hardlink.conflicts || 0,
          skipped: e.hardlink.skipped || 0,
          bytes: e.hardlink.bytes || 0,
          error: e.hardlink.error || '',
          attempts: e.hardlink.attempts || 0,
          retryAt: e.hardlink.retryAt || 0,
        }
        : null,
    };
  }

  extrasPublic(limit?: number) {
    return this.data.extras.slice(0, limit).map((x) => this.publicExtra(x));
  }

  pushExtra(rec: Extra) {
    const clean = { ...rec };
    delete clean.buffer;
    this.data.extras.unshift(clean);
    if (this.data.extras.length > 300) this.data.extras.length = 300;
    this.store.scheduleSave();
  }

  magnetName(magnet: string) {
    try {
      const idx = String(magnet).indexOf('?');
      if (idx < 0) return '';
      const params = new URLSearchParams(String(magnet).slice(idx + 1));
      return String(params.get('dn') || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    } catch {
      return '';
    }
  }

  extraName(input: Input, fileName?: string, emptyName = '未命名补番') {
    const magnet = String(input.magnet || '').trim();
    const hash = magnetInfoHash(magnet);
    const fallback = fileName ? fileName.replace(/\.torrent$/i, '') : this.magnetName(magnet) || (hash ? `磁力 ${hash.slice(0, 8)}` : '');
    return truncate(String(input.name || '').trim() || fallback || emptyName, 160);
  }

  resolveExtraPaths(payload: Download, name: string) {
    const season = Math.max(0, Math.min(999, Math.trunc(Number(payload.season) || 0)));
    const library = payload.libraryId ? getLibrary(this.data.paths, payload.libraryId) : null;
    const { seriesName, downloadFolder } = payload;
    const context = { name, seriesName, season };
    const fromLibrary = library && !payload.hardlinkDest && payload.hardlinkEnabled !== false;
    const dest = payload.hardlinkDest || (fromLibrary ? resolveLibraryPath(library, context).path : '');
    const destResolved = dest ? this.resolveHardlinkDest(dest, name, season, seriesName) : '';
    const layout = fromLibrary ? libraryImportTemplate(library) : '';
    let savePath = '';
    if (!payload.qbDefaultPath) {
      let directory = payload.downloadLibraryId ? getLibrary(this.data.paths, payload.downloadLibraryId).root : payload.savePath;
      let expandedName = false;
      if (!payload.downloadLibraryId && payload.expandDownloadName) {
        directory = directory.replace(/\$?\{\{\s*name\s*\}\}|\$\{\s*name\s*\}/gi, () => {
          expandedName = true;
          const part = sanitizeShareName(name);
          if (!part) throw badRequest('请填写有效的补番任务名称');
          return part;
        });
      }
      const fallback = payload.useTaskNameFolder && directory && !expandedName ? name : '';
      savePath = resolveExtraDownloadDirectory(directory, downloadFolder || fallback);
    }
    return { libraryId: library?.id || '', season, dest, destResolved, layout, savePath };
  }

  previewPaths(input: Input) {
    const src = input || {};
    const entries = Array.isArray(src.entries) && src.entries.length ? src.entries : [{}];
    if (entries.length > 300) throw badRequest('一次最多预览 300 个补番任务');
    return {
      entries: entries.map((value) => {
        const entry = value || {};
        const options = downloadOptions({ ...src, season: entry.season ?? src.season });
        const name = this.extraName({ ...src, ...entry }, entry.fileName ? torrentFileName(entry.fileName) : '', '〈名称〉');
        try {
          const plan = this.resolveExtraPaths(options, name);
          return { name, savePath: plan.savePath, destResolved: options.hardlinkEnabled ? plan.destResolved : '' };
        } catch (error) {
          return { name, error: (error as Error).message };
        }
      }),
    };
  }

  async addExtra(input: Input) {
    const src = input || {};
    const magnet = String(src.magnet || '').trim();
    if (!magnet) throw badRequest('请粘贴磁力链接', 'EMPTY_MAGNET');
    if (!/^magnet:\?/i.test(magnet)) throw badRequest('磁力链接应以 magnet:? 开头', 'BAD_MAGNET');
    const hash = magnetInfoHash(magnet);
    if (!hash) throw badRequest('无法从磁力链接解析 infohash，请检查链接', 'BAD_MAGNET_HASH');
    const name = this.extraName(src);
    return this.submitExtra({
      source: 'magnet',
      magnet,
      hash,
      name,
      ...downloadOptions(src),
    });
  }

  async addExtraFile(input: Input) {
    const src = input || {};
    const b64 = String(src.fileBase64 || '').replace(/^data:[^,]+,/, '');
    if (!b64) throw badRequest('请选择 .torrent 文件', 'EMPTY_FILE');
    let buffer;
    try {
      buffer = Buffer.from(b64, 'base64');
    } catch {
      throw badRequest('种子文件内容无效', 'BAD_FILE');
    }
    if (!buffer || !buffer.length) throw badRequest('种子文件内容为空', 'EMPTY_FILE');
    if (buffer.length > 8 * 1024 * 1024) throw badRequest('种子文件过大（上限 8MB）', 'FILE_TOO_LARGE');
    let parsed;
    try {
      parsed = parseTorrentInfo(buffer);
    } catch (e) {
      throw badRequest(`种子文件解析失败：${(e as Error).message}`, 'BAD_TORRENT');
    }
    if (!parsed) throw badRequest('种子文件解析失败：缺少有效的 info 字典', 'BAD_TORRENT');
    const fileName = torrentFileName(src.fileName);
    const name = this.extraName(src, fileName);
    return this.submitExtra({
      source: 'file',
      buffer,
      fileName,
      hash: parsed.hash,
      name,
      ...downloadOptions(src),
    });
  }

  async submitExtra(payload: Submission) {
    const name = truncate(String(payload.name || '未命名补番'), 160);
    const { season, libraryId, dest, layout, savePath } = this.resolveExtraPaths(payload, name);
    const rec: Extra = {
      id: uid('x_'),
      createdAt: nowMs(),
      ok: false,
      error: '',
      name,
      source: payload.source,
      magnet: payload.magnet || '',
      hash: String(payload.hash || '').toLowerCase(),
      fileName: payload.fileName || '',
      savePath,
      libraryId,
      seriesName: payload.seriesName,
      category: payload.category || '',
      tags: payload.tags || '',
      paused: !!payload.paused,
      qb: null,
      hardlink: {
        dest,
        layout,
        season,
        enabled: payload.hardlinkEnabled !== false,
        rename: !!payload.rename,
        offset: clampOffset(payload.offset),
        subOffset: payload.subOffset == null
          ? null
          : clampOffset(payload.subOffset),
        done: false,
        at: 0,
        files: 0,
        videos: 0,
        subs: 0,
        linked: 0,
        existed: 0,
        conflicts: 0,
        skipped: 0,
        bytes: 0,
        error: '',
        attempts: 0,
        retryAt: 0,
      },
    };
    if (!/^[a-f0-9]{40}$/.test(rec.hash)) throw badRequest('无法确定种子 infohash', 'BAD_HASH');
    const dupRecord = this.data.extras.find((x) => x.ok && x.hash === rec.hash);
    if (dupRecord) throw httpError(409, `该种子已在补番记录中：${dupRecord.name}`, 'EXTRA_DUPLICATE');
    let inQb = false;
    try { inQb = await this.qb().hasTorrent(rec.hash); } catch { inQb = false; }
    if (inQb) {
      rec.error = 'qBittorrent 中已存在相同种子（infohash 相同）';
      this.pushExtra(rec);
      throw httpError(409, rec.error, 'EXTRA_IN_QB');
    }
    try {
      const opts = { savePath: rec.savePath, category: rec.category, tags: rec.tags, paused: rec.paused };
      if (rec.source === 'file') await this.qb().addTorrent({ ...opts, buffer: payload.buffer, filename: rec.fileName });
      else await this.qb().addTorrent({ ...opts, urls: rec.magnet });
      rec.ok = true;
      this.pushExtra(rec);
      this.log('info', `补番已提交「${rec.name}」${rec.savePath ? ` → ${rec.savePath}` : ''}（${rec.source === 'file' ? '种子文件' : '磁力链接'}）`);
      return this.publicExtra(rec);
    } catch (e) {
      rec.ok = false;
      rec.error = (e as Error).message;
      this.pushExtra(rec);
      throw e;
    }
  }

  /** 把 qB 的 torrents/info 条目转成记录里保存的 qb 快照 */
  qbSnapshot(t: Torrent | undefined, fallbackName: string) {
    if (!t) return null;
    return {
      state: String(t.state || ''),
      progress: Number(t.progress) || 0,
      size: Number(t.size) || 0,
      dlspeed: Number(t.dlspeed) || 0,
      upspeed: Number(t.upspeed) || 0,
      eta: Number(t.eta) || 0,
      savePath: String(t.save_path || ''),
      name: String(t.name || fallbackName || ''),
      at: nowMs(),
    };
  }

  /** 刷新一批补番记录的 qB 状态，返回 hash → info 的映射 */
  async refreshExtraQb(list: Extra[]) {
    let info: Torrent[] = [];
    let error = '';
    try {
      info = await this.qb().torrentsInfo(list.map((x) => x.hash)) as Torrent[];
    } catch (e) {
      error = (e as Error).message;
    }
    const map = new Map(info.map((t) => [String(t.hash || '').toLowerCase(), t]));
    let changed = false;
    for (const x of list) {
      const next = this.qbSnapshot(map.get(String(x.hash).toLowerCase()), x.name);
      if (JSON.stringify(next) !== JSON.stringify(x.qb || null)) {
        x.qb = next;
        changed = true;
      }
    }
    return { map, error, changed };
  }

  async extrasStatus() {
    const list = this.data.extras.filter((x) => x.hash);
    if (!list.length) return { ok: true, at: nowMs(), extras: this.extrasPublic(), missing: 0 };
    const { error, changed } = await this.refreshExtraQb(list);
    if (changed) this.store.scheduleSave();
    const linked = await this.autoHardlink(list);
    return {
      ok: !error,
      error,
      at: nowMs(),
      missing: error ? 0 : list.filter((x) => !x.qb).length,
      hardlinked: linked,
      extras: this.extrasPublic(),
    };
  }

  // ---------- 补番硬链接 ----------

  /** 这条记录是否还等着做硬链接 */
  // ---------- 自动与手动入库 ----------

  wantsHardlink(x: Extra) {
    return !!(x && x.ok && x.hash && x.hardlink && x.hardlink.dest
      && x.hardlink.enabled !== false && !x.hardlink.done);
  }

  bumpHardlinkRetry(hl: ExtraLink) {
    hl.attempts = (Number(hl.attempts) || 0) + 1;
    const delay = Math.min(60 * 60000, 2 * 60000 * Math.pow(2, Math.min(5, hl.attempts - 1)));
    hl.retryAt = nowMs() + delay;
  }

  /** 下载完成（progress 到 1）后自动硬链接，最多一次处理 3 条 */
  async autoHardlink(list: Extra[]) {
    const ready = list.filter((x) => this.wantsHardlink(x)
      && Number(x.qb && x.qb.progress) >= 0.9999
      && nowMs() >= Number(x.hardlink.retryAt || 0));
    let done = 0;
    for (const x of ready.slice(0, 3)) {
      try {
        const result = await this.linkExtraRecord(x);
        if (result) done++;
      } catch { /* 单条失败不影响其它记录 */ }
    }
    return done;
  }

  /** 对一条记录执行硬链接（自动与手动共用） */
  async linkExtraRecord(x: Extra) {
    if (!x || !x.hardlink || !x.hardlink.dest) return null;
    if (x.hardlink.enabled === false) return null;
    if (this.hardlinkBusy.has(x.id)) return null;
    this.hardlinkBusy.add(x.id);
    const prevError = x.hardlink.error;
    const fail = (message: string) => {
      x.hardlink.error = message;
      this.bumpHardlinkRetry(x.hardlink);
      this.store.scheduleSave();
      // 同一错误只记一次，避免轮询刷日志
      if (prevError !== message) this.log('error', `补番硬链接失败「${x.name}」：${message}`);
      return null;
    };
    try {
      const cfg = this.publicHardlinkConfig();
      let info: Torrent[] = [];
      try {
        info = await this.qb().torrentsInfo([x.hash]) as Torrent[];
      } catch (e) {
        return fail(`读取 qBittorrent 任务失败：${(e as Error).message}`);
      }
      const t = info[0] || null;
      if (!t) return fail('qBittorrent 中找不到该任务（可能已被删除）');
      const snapshot = this.qbSnapshot(t, x.name);
      if (snapshot) x.qb = snapshot;
      const progress = Number(t.progress) || 0;
      if (progress < 0.9999) {
        x.hardlink.error = `等待下载完成（${Math.round(progress * 100)}%）`;
        x.hardlink.retryAt = 0;
        this.store.scheduleSave();
        return { ok: false, notReady: true, error: x.hardlink.error };
      }
      let files: TorrentFile[] = [];
      try {
        files = await this.qb().torrentsFiles(x.hash) as TorrentFile[];
      } catch (e) {
        return fail(`读取种子文件列表失败：${(e as Error).message}`);
      }
      // 外挂字幕库里的文件一起参与规划（配对、重命名与种子内字幕同一套逻辑）
      const subEntries = this.extraSubFileEntries(x);
      if (subEntries.length) files = files.concat(subEntries);
      const result = await hardlink.runHardlink({
        savePath: String(t.save_path || (x.qb && x.qb.savePath) || ''),
        destRoot: this.resolveHardlinkDest(x.hardlink.dest, x.name, x.hardlink.season, x.seriesName),
        files,
        name: x.name,
        season: Number(x.hardlink.season) || 0,
        mode: cfg.mode,
        videoExts: cfg.videoExts,
        subExts: cfg.subExts,
        excludeDirs: cfg.excludeDirs,
        excludeTags: cfg.excludeTags,
        includeFonts: cfg.includeFonts,
        rename: !!x.hardlink.rename,
        renamePattern: cfg.renamePattern,
        offset: Number(x.hardlink.offset) || 0,
        subOffset: x.hardlink.subOffset == null ? null : (Number(x.hardlink.subOffset) || 0),
        extensions: cfg.videoExts,
        stripRoot: cfg.stripRoot,
      });
      const hl = x.hardlink;
      hl.at = nowMs();
      hl.files = result.files || 0;
      hl.videos = result.videos || 0;
      hl.subs = result.subs || 0;
      hl.linked = result.linked || 0;
      hl.existed = result.existed || 0;
      hl.conflicts = result.conflicts || 0;
      hl.skipped = result.skipped || 0;
      hl.bytes = result.bytes || 0;
      hl.error = result.ok ? '' : (result.error || '硬链接失败');
      if (result.ok && result.stats?.subtitleUnmatched) {
        hl.error = `${result.stats.subtitleUnmatched} 个字幕未匹配到视频，请检查文件名和集数偏移后重新入库`;
      }
      // 没有匹配扩展名的文件时重试也没意义，照样标记完成并留下提示
      hl.done = !!result.ok || !!result.empty;
      if (result.ok && (result.linked || result.copied || result.existed)) hl.lastDest = result.destRoot;
      if (hl.done) {
        hl.attempts = 0;
        hl.retryAt = 0;
        const content = cfg.mode === 'mirror'
          ? `新建 ${hl.linked} 个${hl.existed ? `，已存在 ${hl.existed} 个` : ''}`
          : `${hl.videos} 集 + ${hl.subs} 字幕（新建 ${hl.linked}，已存在 ${hl.existed}，跳过 ${hl.conflicts}）`;
        this.log('info', `补番硬链接「${x.name}」：${content} → ${result.destRoot}${hl.error ? `（${hl.error}）` : ''}`);
      } else {
        this.bumpHardlinkRetry(hl);
        if (prevError !== hl.error) this.log('error', `补番硬链接失败「${x.name}」：${hl.error}`);
      }
      this.store.scheduleSave();
      return result;
    } finally {
      this.hardlinkBusy.delete(x.id);
    }
  }

  /** 修改某条补番的硬链接目录 / 季 / 开关 / 偏移（空目录 = 取消硬链接；subOffset 传空 = 跟随整体偏移） */
  updateExtraHardlink(id: string, input: Input) {
    const x = this.data.extras.find((e) => e.id === id);
    if (!x) throw httpError(404, '补番记录不存在', 'EXTRA_NOT_FOUND');
    if (this.hardlinkBusy.has(x.id)) throw httpError(409, '硬链接正在执行，请稍后修改入库设置', 'HARDLINK_BUSY');
    const src = input || {};
    const season = src.season === undefined
      ? Number(x.hardlink && x.hardlink.season) || 0
      : Math.max(0, Math.min(999, Math.trunc(Number(src.season) || 0)));
    const seriesName = src.seriesName === undefined ? (x.seriesName || '') : truncate(String(src.seriesName || '').trim(), 160);
    const previousLayout = x.hardlink?.layout || '';
    const template = String(src.dest === undefined ? (previousLayout || x.hardlink?.dest || '') : (src.dest || '')).trim();
    const layout = template === previousLayout ? previousLayout : '';
    if (layout.includes('${season}') && season < 1) throw badRequest('请填写 1–999 的季号以展开媒体库目录');
    const resolved = this.resolveHardlinkDest(template, x.name, season, seriesName);
    const dest = layout ? resolved : template;
    if (!x.hardlink) {
      x.hardlink = {
        dest: '', season: 0, enabled: true, rename: false, offset: 0, subOffset: null,
        done: false, at: 0, files: 0, videos: 0, subs: 0,
        linked: 0, existed: 0, conflicts: 0, skipped: 0, bytes: 0, error: '', attempts: 0, retryAt: 0,
      };
    }
    const enabled = src.enabled === undefined ? x.hardlink.enabled !== false : !!src.enabled;
    const rename = src.rename === undefined ? !!x.hardlink.rename : !!src.rename;
    // 整体偏移：接受 offset（新）/ videoOffset（旧）入参；字幕偏移：空串/null = 跟随
    const offset = (src.offset !== undefined || src.videoOffset !== undefined)
      ? clampOffset(src.offset !== undefined ? src.offset : src.videoOffset)
      : (Number(x.hardlink.offset) || 0);
    const subOffset = src.subOffset === undefined
      ? (x.hardlink.subOffset == null ? null : (Number(x.hardlink.subOffset) || 0))
      : (src.subOffset === '' || src.subOffset == null ? null : clampOffset(src.subOffset));
    const curOffset = Number(x.hardlink.offset) || 0;
    const curSubOffset = x.hardlink.subOffset == null ? null : (Number(x.hardlink.subOffset) || 0);
    const changed = dest !== x.hardlink.dest
      || layout !== previousLayout
      || seriesName !== (x.seriesName || '')
      || season !== (Number(x.hardlink.season) || 0)
      || rename !== !!x.hardlink.rename
      || offset !== curOffset
      || subOffset !== curSubOffset;
    const reenabled = enabled && x.hardlink.enabled === false;
    if (changed || reenabled) {
      if (!x.hardlink.lastDest && x.hardlink.done && !x.hardlink.error) {
        x.hardlink.lastDest = this.publicExtra(x).hardlink!.lastDest;
      }
      x.seriesName = seriesName;
      x.hardlink.dest = dest;
      x.hardlink.layout = layout;
      x.hardlink.season = season;
      x.hardlink.rename = rename;
      x.hardlink.offset = offset;
      x.hardlink.subOffset = subOffset;
      x.hardlink.enabled = enabled;
      x.hardlink.done = false;
      x.hardlink.at = 0;
      x.hardlink.files = 0;
      x.hardlink.videos = 0;
      x.hardlink.subs = 0;
      x.hardlink.linked = 0;
      x.hardlink.existed = 0;
      x.hardlink.conflicts = 0;
      x.hardlink.skipped = 0;
      x.hardlink.bytes = 0;
      x.hardlink.error = '';
      x.hardlink.attempts = 0;
      x.hardlink.retryAt = 0;
      this.store.save();
      const shown = resolved || '不硬链接';
      const extraBits = [];
      if (rename) extraBits.push('重命名');
      if (offset) extraBits.push(`整体${offset > 0 ? '+' : ''}${offset}`);
      if (subOffset == null) {
        if (offset) extraBits.push('字幕跟随整体');
      } else if (subOffset) {
        extraBits.push(`字幕${subOffset > 0 ? '+' : ''}${subOffset}`);
      }
      this.log('info', `补番硬链接目标已改为「${shown}」${extraBits.length ? `（${extraBits.join('，')}）` : ''}${enabled ? '' : '，已关闭'}：${x.name}`);
    } else if (enabled !== (x.hardlink.enabled !== false)) {
      x.hardlink.enabled = enabled;
      this.store.save();
      this.log('info', `补番硬链接已${enabled ? '开启' : '关闭'}：${x.name}`);
    }
    return this.publicExtra(x);
  }

  /** 手动触发某条补番的硬链接 */
  async linkExtra(id: string) {
    const x = this.data.extras.find((e) => e.id === id);
    if (!x) throw httpError(404, '补番记录不存在', 'EXTRA_NOT_FOUND');
    if (!x.hardlink || !x.hardlink.dest) throw badRequest('这条补番没有设置硬链接目录', 'HARDLINK_NO_DEST');
    if (x.hardlink.enabled === false) throw badRequest('这条补番已关闭入库，可在「详情 → 入库设置」中开启', 'HARDLINK_DISABLED');
    if (this.hardlinkBusy.has(x.id)) throw httpError(409, '硬链接正在执行，请稍等', 'HARDLINK_BUSY');
    const result = await this.linkExtraRecord(x);
    if (!result) throw httpError(409, x.hardlink.error || '硬链接未执行', 'HARDLINK_FAILED');
    if ('notReady' in result) throw httpError(409, result.error || '尚未下载完成', 'HARDLINK_NOT_READY');
    return { ok: !!result.ok, result, extra: this.publicExtra(x) };
  }

  /** 后台巡检：只处理等着硬链接的记录，避免每轮都拉全部补番状态 */
  async hardlinkTick() {
    if (this.hardlinkTicking || !this.data.qb.baseUrl) return;
    const now = nowMs();
    const pending = this.data.extras.filter((x) => this.wantsHardlink(x) && now >= Number(x.hardlink.retryAt || 0));
    if (!pending.length) return;
    this.hardlinkTicking = true;
    try {
      const { error, changed } = await this.refreshExtraQb(pending);
      if (changed) this.store.scheduleSave();
      if (!error) await this.autoHardlink(pending);
    } catch { /* 下一轮再说 */ } finally {
      this.hardlinkTicking = false;
    }
  }

  async deleteExtra(id: string, opts?: { deleteTorrent?: boolean; deleteFiles?: boolean }) {
    const x = this.data.extras.find((e) => e.id === id);
    if (!x) throw httpError(404, '补番记录不存在', 'EXTRA_NOT_FOUND');
    const options = opts || {};
    let deletedTorrent = false;
    if (options.deleteTorrent && x.hash) {
      await this.qb().deleteTorrents([x.hash], !!options.deleteFiles);
      deletedTorrent = true;
    }
    this.data.extras = this.data.extras.filter((e) => e.id !== id);
    try { fs.rmSync(this.subsDir(id), { recursive: true, force: true }); } catch { /* ignore */ }
    this.store.save();
    this.log('info', `已删除补番记录「${x.name}」${deletedTorrent ? '（同时删除 qB 任务）' : ''}`);
    return { ok: true, deletedTorrent };
  }

  /**
   * 补番记录的「可迁移」形态：只保留配置，丢掉与本机 qBittorrent / 硬链接进度绑定的运行态。
   * 导出与导入共用，避免旧备份或手工文件把 qB 快照、已完成标记带回来。
   */
  portableExtra(x: Extra) {
    const e: Partial<Extra> = x || {};
    const hl: Partial<Omit<ExtraLink, 'subOffset'>> & { subOffset?: number | null | '' } = e.hardlink && typeof e.hardlink === 'object' ? e.hardlink : {};
    // eslint-disable-next-line no-unused-vars -- 故意从 rest 中剥离 qB 运行快照
    const { qb, ...rest } = e; // qB 运行快照不跨机器迁移
    return {
      ...rest,
      hardlink: {
        dest: String(hl.dest || ''),
        layout: String(hl.layout || ''),
        season: Math.max(0, Math.min(999, Number(hl.season) || 0)),
        enabled: hl.enabled !== false,
        rename: !!hl.rename,
        offset: clampOffset(hl.offset),
        subOffset: hl.subOffset == null || hl.subOffset === '' ? null : clampOffset(hl.subOffset),
      },
    };
  }
}

export = { ExtrasService };
