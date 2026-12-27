import fs = require('node:fs/promises');
import { constants, type BigIntStats } from 'node:fs';
import path = require('node:path');
import { createHash, createHmac, randomBytes } from 'node:crypto';
import util = require('./util');
import { planSeason, parseExtensions, extensionOf, DEFAULT_SUB_EXTENSIONS } from './hardlink';
import archive = require('./archive');
import { resolveLibraryPath, type LibraryPath } from './library-paths';
import regex = require('./media-rename-regex');
import media = require('./media-library');
import type { StoreData } from './store-model';

const { badRequest, httpError } = util;
const { extractArchive } = archive;
const { renameWithRegex } = regex;
const { openRoot, scanSource, directoryState, inside, lstat, fingerprint, sameFile, sameSource, diskError } = media;

type Root = Awaited<ReturnType<typeof openRoot>>;
type Scanned = Awaited<ReturnType<typeof scanSource>>[number];
type Local = Scanned & { root?: Root };
type Upload = { name: string; size: number; data: Buffer };
type MediaFile = Local | Upload;
type Config = Partial<StoreData['hardlink']>;
type Action = 'subtitles' | 'rename';
type Body = Partial<Parameters<typeof renameWithRegex>[1]> & {
  target?: string;
  source?: string;
  files?: unknown;
  token?: string;
  rule?: string;
  name?: string;
  season?: number;
  offset?: number;
  subtitleOffset?: number;
};
interface Entry {
  file: MediaFile;
  group?: string;
  name: string | null;
  reason: string;
}
interface Row {
  source: string;
  target: string;
  status: 'ready' | 'conflict' | 'skipped' | 'done' | 'failed';
  reason: string;
}

const previewKey = randomBytes(32);
const MAX_UPLOAD = 8 * 1024 * 1024;
const MAX_SUBTITLE_BYTES = 64 * 1024 * 1024;
const subtitleExts = parseExtensions(DEFAULT_SUB_EXTENSIONS);

async function openTarget(body: Body, library?: LibraryPath | null) {
  if (!library) return openRoot(body.target, '操作目录');
  const base = await openRoot(library.root, '媒体库根目录');
  const { folders } = resolveLibraryPath(library, body);
  const target = await openRoot(path.join(base.location, ...folders), '番剧目录');
  if (!inside(base.location, target.location)) throw badRequest('番剧目录超出所选媒体库');
  return target;
}

function appendUploads(input: unknown, files: MediaFile[]) {
  if (!Array.isArray(input) || !input.length || input.length > 100) throw badRequest('请选择 1–100 个字幕文件或压缩包');
  let uploaded = 0;
  let expanded = 0;
  for (const entry of input) {
    if (typeof entry?.name !== 'string' || !entry.name || /[\\/\u0000]/.test(entry.name) || typeof entry.data !== 'string') {
      throw badRequest('无效的字幕上传文件');
    }
    const bytes = Buffer.from(entry.data, 'base64');
    uploaded += bytes.length;
    if (uploaded > MAX_UPLOAD) throw badRequest('字幕上传总大小不能超过 8 MiB');
    const entries = extractArchive(entry.name, bytes)?.entries ?? [{ name: entry.name, data: bytes }];
    for (const file of entries) {
      if (!subtitleExts.has(extensionOf(file.name))) continue;
      expanded += file.data.length;
      if (expanded > MAX_SUBTITLE_BYTES || files.length >= 5000) throw badRequest('解压后的字幕超过处理上限，请分批导入');
      files.push({ name: file.name, size: file.data.length, data: file.data });
    }
  }
}

async function subtitleEntries(body: Body, videos: Scanned[], config: Config) {
  if (!videos.length) throw badRequest('操作目录这一层没有可配对的视频');
  const offset = Number(body.subtitleOffset ?? 0);
  if (!Number.isInteger(offset) || Math.abs(offset) > 999) throw badRequest('字幕集数偏移须为 -999 到 999 的整数');
  const source = body.source ? await openRoot(body.source, '字幕来源目录') : null;
  const files: MediaFile[] = [];
  if (source) {
    for (const file of await scanSource(source.location, new Set())) {
      if (subtitleExts.has(extensionOf(file.name))) files.push({ ...file, root: source });
    }
  } else {
    appendUploads(body.files, files);
  }
  if (!files.length) throw badRequest('没有找到支持的字幕文件');
  const result = planSeason({ ...config, files: [...videos, ...files.map((file, i) => ({ ...file, abs: String(i) }))], subExts: subtitleExts, subOffset: offset });
  if (result.truncated) throw badRequest('可配对文件超过单次处理上限，请分批导入');
  const matched = new Map(result.files.filter((file) => file.kind === 'sub').map((file) => [Number(file.abs), file.dest]));
  return files.map((file, i) => ({ file, name: matched.get(i) || '', reason: file.size ? '未匹配到正片或目标重名' : '字幕文件为空' }));
}

function groupByVideo(planned: ReturnType<typeof planSeason>['files']) {
  return new Map(planned.map((item) => [item.src, item.pairedVideo || item.src]));
}

// 文字和正则替换会处理同集的所有版本，不能只按入库规划选中的正片分组。
function replacementGroups(files: Scanned[], config: Config) {
  const groups = groupByVideo(planSeason({ ...config, files, subExts: subtitleExts }).files);
  const stems = new Map<string, string>();
  for (const { name } of files) {
    if (subtitleExts.has(extensionOf(name))) continue;
    const stem = path.parse(name).name.toLowerCase();
    if (!stems.has(stem)) stems.set(stem, name);
    groups.set(name, stems.get(stem)!);
  }
  for (const { name } of files) {
    if (!subtitleExts.has(extensionOf(name))) continue;
    let stem = path.parse(name).name.toLowerCase();
    // 只移除已知标签，保留集号和标题，无法精确配对时沿用入库规划。
    while (!stems.has(stem)) {
      const suffix = /[.](?:zh(?:[-_](?:cn|sg|tw|hk|hans|hant))?|chs|cht|sc|tc|en(?:[-_](?:us|gb))?|eng|ja|jpn|v[0-9]+|sub[0-9]+)$/.exec(stem);
      if (!suffix) break;
      stem = stem.slice(0, suffix.index);
    }
    if (stems.has(stem)) groups.set(name, stems.get(stem)!);
  }
  return groups;
}

async function renameEntries(body: Body, files: Scanned[], config: Config) {
  if (body.rule === 'episode') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const offset = Number(body.offset ?? 0);
    if (!name || name.length > 120) throw badRequest('番剧名称需为 1–120 个字符');
    if (!Number.isInteger(offset) || Math.abs(offset) > 999) throw badRequest('集数偏移须为 -999 到 999 的整数');
    const result = planSeason({ ...config, files, subExts: subtitleExts, name, season: body.season, offset, rename: true });
    if (result.truncated) throw badRequest('可重命名文件超过单次处理上限，请分批整理');
    const names = new Map(result.files.map((file) => [file.src, file.dest]));
    const groups = groupByVideo(result.files);
    return files.map((file) => ({ file, group: groups.get(file.name), name: names.get(file.name) || '', reason: '未识别集数或没有可配对的正片' }));
  }
  if ((body.rule !== 'replace' && body.rule !== 'regex') || typeof body.find !== 'string' || !body.find || body.find.length > 240
    || typeof body.replacement !== 'string' || body.replacement.length > 240) {
    throw badRequest('请填写要查找的文字，查找与替换内容均不能超过 240 个字符');
  }
  const { find, replacement } = body;
  const names = body.rule === 'regex' ? await renameWithRegex(files.map((file) => file.name), { ...body, find, replacement }) : null;
  const groups = replacementGroups(files, config);
  return files.map((file, index) => {
    const group = groups.get(file.name);
    if (names) return { file, group, name: names[index], reason: '替换后文件名为空' };
    const ext = path.extname(file.name);
    const stem = file.name.slice(0, -ext.length).replaceAll(find, () => replacement);
    return { file, group, name: stem ? `${stem}${ext}` : '', reason: '替换后文件名为空' };
  });
}

function validFilename(name: string) {
  return Buffer.byteLength(name) <= 255 && !/[\\/:*?"<>|\u0000-\u001f]/.test(name) && !/[.\s]$/.test(name)
    && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}

async function buildPlan(action: Action, body: Body, config: Config, library?: LibraryPath | null) {
  const target = await openTarget(body, library);
  const videoExts = parseExtensions(config.videoExts);
  const found = await scanSource(target.location, new Set(), false);
  const videos = found.filter((file) => videoExts.has(extensionOf(file.name)));
  const media = found.filter((file) => videoExts.has(extensionOf(file.name)) || subtitleExts.has(extensionOf(file.name)));
  const entries: Entry[] = action === 'subtitles' ? await subtitleEntries(body, videos, config) : await renameEntries(body, media, config);
  const targets = new Map<string, number>();
  for (const { name } of entries) {
    if (name) targets.set(name.toLowerCase(), (targets.get(name.toLowerCase()) || 0) + 1);
  }
  const rows: Row[] = [];
  for (const { file, name, reason } of entries) {
    const row: Row = { source: file.name, target: name || '', status: 'ready', reason: '' };
    if (name === null) Object.assign(row, { status: 'conflict', reason: '替换后的文件名过长' });
    else if (!name) Object.assign(row, { status: 'skipped', reason });
    else if (action === 'rename' && file.name === name) Object.assign(row, { status: 'skipped', reason: body.rule === 'regex' ? '未匹配或名称相同' : '名称相同' });
    else if (!validFilename(name)) Object.assign(row, { status: 'conflict', reason: '目标文件名无效' });
    else if ((targets.get(name.toLowerCase()) || 0) > 1 || await lstat(path.join(target.location, name))) {
      Object.assign(row, { status: 'conflict', reason: '目标重名，保留已有文件' });
    }
    rows.push(row);
  }
  const blockedGroups = new Set(rows.flatMap((row, index) =>
    row.status === 'conflict' && entries[index].group ? [entries[index].group] : [],
  ));
  for (const [index, row] of rows.entries()) {
    const group = entries[index].group;
    if (row.status === 'ready' && group && blockedGroups.has(group)) {
      Object.assign(row, { status: 'skipped', reason: '配对的正片或字幕有冲突，保留原名' });
    }
  }
  const identify = (file: MediaFile) => 'stat' in file ? [file.root?.location, fingerprint(file.stat)] : createHash('sha256').update(file.data).digest('hex');
  const token = createHmac('sha256', previewKey).update(JSON.stringify([
    action, target.location, fingerprint(target.stat).slice(0, 2), rows,
    videos.map((file) => [file.name, identify(file)]), entries.map(({ file }) => identify(file)),
  ])).digest('hex');
  return { target, entries, report: { directory: target.location, rows, token } };
}

async function verifySource(root: Root, file: Local) {
  const segments = file.name.split('/');
  const state = await directoryState(root, segments.slice(0, -1));
  const location = path.join(root.location, ...segments);
  if (!state.exists || !sameSource(await lstat(location), file.stat)) throw new Error('源文件已变化，请重新预览');
  return location;
}

async function removeOwnFile(location: string, stat: BigIntStats) {
  if (sameFile(await lstat(location), stat)) await fs.unlink(location);
}

async function writeSubtitle(file: MediaFile, destination: string) {
  if ('stat' in file) {
    if (!file.root) throw new Error('缺少字幕来源目录');
    const source = await verifySource(file.root, file);
    await fs.copyFile(source, destination, constants.COPYFILE_EXCL);
    return;
  }
  const handle = await fs.open(destination, 'wx');
  try {
    await handle.writeFile(file.data);
  } catch (error) {
    const stat = await handle.stat({ bigint: true });
    await handle.close();
    await removeOwnFile(destination, stat);
    throw error;
  }
  await handle.close();
}

async function renameFile(root: Root, file: Local, destination: string) {
  const source = await verifySource(root, file);
  // link 会拒绝已存在的目标。先建立新名称，失败时保留源文件。
  await fs.link(source, destination);
  try {
    if (!sameSource(await lstat(destination), file.stat)) throw new Error('源文件已变化，请重新预览');
    await verifySource(root, file);
    await fs.unlink(source);
  } catch (error) {
    if (sameFile(await lstat(source), file.stat)) await removeOwnFile(destination, file.stat);
    throw error;
  }
}

async function runMediaTool(action: Action, apply: boolean, body: Body, config: Config, library?: LibraryPath | null) {
  if (apply && !/^[a-f0-9]{64}$/.test(body.token || '')) throw badRequest('请先生成预览');
  const { target, entries, report } = await buildPlan(action, body, config, library);
  if (!apply) return report;
  if (body.token !== report.token) throw httpError(409, '目录或文件已变化，请重新生成预览', 'MEDIA_PREVIEW_CHANGED');
  for (const [index, row] of report.rows.entries()) {
    if (row.status !== 'ready') continue;
    const { file } = entries[index];
    try {
      await directoryState(target, []);
      const destination = path.join(target.location, row.target);
      if (action === 'subtitles') await writeSubtitle(file, destination);
      else if ('stat' in file) await renameFile(target, file, destination);
      else throw new Error('重命名需要本地文件');
      row.status = 'done';
    } catch (error) {
      Object.assign(row, { status: 'failed', reason: diskError(error) });
    }
  }
  return { ...report, token: undefined };
}

export = { runMediaTool };
