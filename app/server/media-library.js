// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
const fs = require('node:fs/promises');
const node_fs_1 = require('node:fs');
const path = require('node:path');
const node_crypto_1 = require('node:crypto');
const util = require('./util');
const hardlink_1 = require('./hardlink');
const library_paths_1 = require('./library-paths');
const { badRequest, httpError } = util;
const MAX_SCAN = 10000;
const MAX_DEPTH = 16;
const previewKey = (0, node_crypto_1.randomBytes)(32);
const statOptions = { bigint: true };
function sameFile(a, b) {
  return !!a && !!b && a.dev === b.dev && a.ino === b.ino;
}
function sameSource(a, b) {
  return !!a && !!b && sameFile(a, b) && a.size === b.size && a.mtimeNs === b.mtimeNs;
}
function inside(parent, child) {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}
function diskError(cause) {
  const error = cause;
  switch (error.code) {
    case 'EXDEV': return '跨文件系统，无法创建硬链接';
    case 'EACCES':
    case 'EPERM': return '没有访问权限，请检查源目录和媒体库目录的授权';
    case 'ENOENT': return '文件或目录已移动、删除或无法访问';
    case 'EEXIST': return '目标已存在，未覆盖';
    case 'ENOTDIR':
    case 'EISDIR': return '目标路径与已有文件或目录冲突';
    case 'ENOSPC': return '目标存储空间不足';
    case 'EMLINK': return '已达到文件系统的硬链接数量上限';
    default: return error.message;
  }
}
async function lstat(location) {
  try {
    return await fs.lstat(location, statOptions);
  } catch (error) {
    if (error.code === 'ENOENT') {return null;}
    throw error;
  }
}
async function openRoot(value, label) {
  const input = typeof value === 'string' ? value.trim() : '';
  if (!path.isAbsolute(input) || input.includes('\0') || input.length > 4096) {
    throw badRequest(`${label}必须是应用所在设备可访问的绝对路径`);
  }
  try {
    const location = await fs.realpath(input);
    const stat = await lstat(location);
    if (!stat?.isDirectory()) {
      throw badRequest(`${label}请选择实际的文件夹`);
    }
    return { location, stat };
  } catch (error) {
    if (error.status) {throw error;}
    throw badRequest(`${label}：${diskError(error)}`);
  }
}
async function readableAuthorizedRoots(paths) {
  const roots = await Promise.all([...new Set(paths)].map(async (configuredPath) => {
    try {
      const { location } = await openRoot(configuredPath, '授权目录');
      const dir = await fs.opendir(location);
      await dir.close();
      return location;
    } catch {
      return null;
    }
  }));
  return [...new Set(roots.filter((root) => root !== null))];
}
async function browseMediaDirectories(value, authorizedPaths = null) {
  const roots = authorizedPaths === null ? null : await readableAuthorizedRoots(authorizedPaths);
  if (value === '' && roots) {
    return {
      current: '',
      parent: null,
      authorized: true,
      directories: roots.map((root) => ({ name: path.basename(root) || root, path: root })),
    };
  }
  if (value === '' && process.platform === 'win32') {
    const drives = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (letter) => `${letter}:\\`);
    const available = await Promise.all(drives.map(async (drive) => {
      const stat = await lstat(drive).catch(() => null);
      return stat?.isDirectory() ? { name: drive, path: drive } : null;
    }));
    return { current: '', parent: null, directories: available.filter((drive) => drive !== null) };
  }
  const { location } = await openRoot(value === '' ? '/' : value, '浏览目录');
  if (roots && !roots.some((root) => inside(root, location))) {
    throw badRequest('此路径不在 fnOS 提供的已授权目录内');
  }
  let entries;
  try {
    entries = await fs.readdir(location, { withFileTypes: true });
  } catch (error) {
    throw badRequest(`无法读取目录：${diskError(error)}`);
  }
  let parent = path.dirname(location);
  const atRoot = location === parent;
  if (roots?.includes(location) || (atRoot && process.platform === 'win32')) {parent = '';} else if (atRoot) {parent = null;}
  const priority = (name) => atRoot && /^vol(?:ume)?\d+$/i.test(name) ? 0 : 1;
  const directories = entries.filter((entry) => entry.isDirectory())
    .sort((a, b) => priority(a.name) - priority(b.name) || a.name.localeCompare(b.name, 'zh-CN', { numeric: true }))
    .map((entry) => ({ name: entry.name, path: path.join(location, entry.name) }));
  return { current: location, parent, authorized: roots !== null, directories };
}
async function scanSource(root, excludeDirs, recursive = true) {
  const files = [];
  let visited = 0;
  async function walk(location, segments) {
    if (segments.length > MAX_DEPTH) {throw badRequest('源目录层级过深，请选择更具体的番剧目录');}
    const dir = await fs.opendir(location);
    for await (const entry of dir) {
      if (++visited > MAX_SCAN) {throw badRequest('源目录文件过多，请按番剧或季度分批整理');}
      if (entry.name.includes('\\')) {continue;}
      const next = path.join(location, entry.name);
      const parts = [...segments, entry.name];
      if (entry.isDirectory() && recursive && !excludeDirs.has(entry.name.toLowerCase())) {
        await walk(next, parts);
      } else if (entry.isFile()) {
        const stat = await lstat(next);
        if (stat?.isFile()) {files.push({ name: parts.join('/'), size: Number(stat.size), stat });}
      }
    }
  }
  try {
    await walk(root, []);
  } catch (error) {
    if (error.status) {throw error;}
    throw badRequest(`扫描源目录失败：${diskError(error)}`);
  }
  files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }) || (a.name < b.name ? -1 : 1));
  return files;
}
function checkSingleSeason(files, videoExts) {
  const seasons = new Set();
  for (const file of files) {
    if (!file.size || !videoExts.has((0, hardlink_1.extensionOf)(file.name))) {continue;}
    const parts = file.name.split('/');
    const match = /(?:^|[^a-z\d])S(\d{1,2})[\s._-]*E(?:P)?\s*\d/i.exec(parts.pop());
    const folder = parts.map((part) => /^(?:season\s*|s)(\d{1,3})$|^第\s*(\d{1,3})\s*季$/i.exec(part)).find(Boolean);
    const season = match?.[1] ?? folder?.[1] ?? folder?.[2];
    if (season !== undefined) {seasons.add(Number(season));}
    if (seasons.size > 1) {throw badRequest('源目录中发现多季文件，请选择单季目录后分别入库');}
  }
}
async function directoryState(root, segments, create = false) {
  let location = root.location;
  let stat = await lstat(location);
  if (!stat?.isDirectory() || !sameFile(stat, root.stat)) {throw new Error('根目录已变更，请重新生成预览');}
  for (const segment of segments) {
    location = path.join(location, segment);
    let child = await lstat(location);
    if (!child && create) {
      try {
        await fs.mkdir(location);
      } catch (error) {
        if (error.code !== 'EEXIST') {throw error;}
      }
      child = await lstat(location);
    }
    if (!child && !create) {return { stat, exists: false };}
    if (!child?.isDirectory()) {throw new Error(`目录层级被文件或符号链接占用：${segment}`);}
    stat = child;
  }
  return { stat, exists: true };
}
async function targetState(root, parentParts, filename, source, existingParent) {
  const parent = await existingParent;
  const target = path.join(root.location, ...parentParts, filename);
  const existing = parent.exists ? await lstat(target) : null;
  if (existing) {
    return existing.isFile() && sameFile(existing, source)
      ? { status: 'existing', reason: '已是同一个文件的硬链接' }
      : { status: 'conflict', reason: '目标已存在，入库时跳过' };
  }
  if (parent.stat.dev !== source.dev) {return { status: 'blocked', reason: '跨文件系统，无法创建硬链接' };}
  await fs.access(path.join(root.location, ...parent.writableParts), node_fs_1.constants.W_OK | node_fs_1.constants.X_OK);
  return { status: 'ready', reason: '' };
}
async function previewParent(root, segments) {
  // 未来目录尚不存在时，检查将创建它的最近一级现有目录。
  let writableParts = segments;
  let parent = await directoryState(root, writableParts);
  while (!parent.exists) {
    writableParts = writableParts.slice(0, -1);
    parent = await directoryState(root, writableParts);
  }
  return { ...parent, exists: writableParts.length === segments.length, writableParts };
}
function fingerprint(stat) {
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs].map(String);
}
async function planMediaLibrary(input, config, selectedLibrary) {
  const body = input || {};
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const season = Number(body.season);
  const offset = Number(body.offset ?? 0);
  if (!name || name.length > 120) {throw badRequest('番剧名称需为 1–120 个字符');}
  let seriesFolder = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/[.\s]+$/, '');
  if (!seriesFolder) {throw badRequest('番剧名称无法用作目录名');}
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(seriesFolder)) {seriesFolder = `_${seriesFolder}`;}
  if (!Number.isInteger(season) || season < 1 || season > 999) {throw badRequest('季号必须是 1–999 的整数');}
  if (!Number.isInteger(offset) || Math.abs(offset) > 999) {throw badRequest('集数偏移必须是 -999 到 999 的整数');}
  const [source, library] = await Promise.all([openRoot(body.source, '源目录'), openRoot(selectedLibrary?.root || body.library, '媒体库根目录')]);
  const seasonFolder = `Season ${season}`;
  const folders = selectedLibrary ? (0, library_paths_1.resolveLibraryPath)(selectedLibrary, { name, season }).folders : [seriesFolder, seasonFolder];
  const destRoot = path.join(library.location, ...folders);
  if (inside(source.location, destRoot) || inside(destRoot, source.location)) {
    throw badRequest('源目录与目标季目录不能重叠，请选择其他目录');
  }
  const excludeDirs = (0, hardlink_1.parseNameSet)(config.excludeDirs);
  const videoExts = (0, hardlink_1.parseExtensions)(config.videoExts);
  const files = await scanSource(source.location, excludeDirs);
  checkSingleSeason(files, videoExts);
  const planned = (0, hardlink_1.planSeason)({ ...config, excludeDirs, videoExts, files, name, season, offset, rename: body.rename === true });
  if (planned.truncated) {throw badRequest('入库文件超过单次上限，请分批整理');}
  const byName = new Map(files.map((file) => [file.name, file.stat]));
  const parents = new Map();
  const entries = [];
  for (const file of planned.files) {
    const srcStat = byName.get(file.src);
    if (!srcStat) {throw new Error('入库计划中的源文件不在扫描结果中');}
    const parentParts = [...folders, ...file.dest.split('/').slice(0, -1)];
    const filename = path.posix.basename(file.dest);
    const parentKey = parentParts.join('/');
    let state;
    try {
      if (!parents.has(parentKey)) {parents.set(parentKey, previewParent(library, parentParts));}
      state = await targetState(library, parentParts, filename, srcStat, parents.get(parentKey));
    } catch (error) {
      state = { status: 'blocked', reason: diskError(error) };
    }
    entries.push({ row: { source: file.src, target: file.dest, kind: file.kind, ...state }, parentParts, filename, srcStat });
  }
  const rows = entries.map((entry) => entry.row);
  const scanned = files.length;
  const skipped = scanned - new Set(rows.map((row) => row.source)).size;
  const unmatchedSubtitles = planned.stats.subtitleUnmatched;
  const token = (0, node_crypto_1.createHmac)('sha256', previewKey).update(JSON.stringify([
    source.location, destRoot, fingerprint(source.stat).slice(0, 2), fingerprint(library.stat).slice(0, 2),
    skipped, unmatchedSubtitles, entries.map(({ row, srcStat }) => [row, fingerprint(srcStat)]),
  ])).digest('hex');
  return { source, library, entries, preview: { source: source.location, library: library.location, seriesFolder, seasonFolder, folders, destRoot, scanned, skipped, unmatchedSubtitles, rows, token } };
}
async function previewMediaLibrary(input, config, library) {
  return (await planMediaLibrary(input, config, library)).preview;
}
async function applyMediaLibrary(input, config, selectedLibrary) {
  if (typeof input?.token !== 'string' || !/^[\da-f]{64}$/.test(input.token)) {throw badRequest('请先生成入库预览');}
  const { source, library, entries, preview } = await planMediaLibrary(input, config, selectedLibrary);
  if (input.token !== preview.token) {throw httpError(409, '目录、文件或入库规则已变化，请重新生成预览', 'MEDIA_PREVIEW_CHANGED');}
  if (!entries.some(({ row }) => row.kind === 'video')) {throw badRequest('源目录中没有可入库的正片');}
  const rows = [];
  for (const { row, parentParts, filename, srcStat } of entries) {
    if (row.status !== 'ready') {
      rows.push(row);
      continue;
    }
    const srcParts = row.source.split('/');
    const src = path.join(source.location, ...srcParts);
    const target = path.join(library.location, ...parentParts, filename);
    try {
      const sourceParent = await directoryState(source, srcParts.slice(0, -1));
      if (!sourceParent.exists) {throw new Error('源文件目录已移动或删除');}
      const current = await lstat(src);
      if (!current?.isFile() || !sameSource(current, srcStat)) {throw new Error('源文件已变化，请重新预览');}
      await directoryState(library, parentParts, true);
      await fs.link(src, target);
      rows.push({ ...row, status: 'linked' });
    } catch (error) {
      if (error.code === 'EEXIST') {
        const existing = await lstat(target).catch(() => null);
        if (existing?.isFile() && sameFile(existing, srcStat)) {
          rows.push({ ...row, status: 'existing', reason: '已是同一个文件的硬链接' });
          continue;
        }
      }
      rows.push({ ...row, status: 'failed', reason: diskError(error) });
    }
  }
  return { ...preview, token: undefined, rows };
}
module.exports = {
  browseMediaDirectories, previewMediaLibrary, applyMediaLibrary,
  openRoot, scanSource, directoryState, inside, lstat, fingerprint, sameFile, sameSource, diskError,
};
