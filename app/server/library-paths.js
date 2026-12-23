// Generated from server/src/ by npm run build:server. Do not edit.
'use strict';
Object.defineProperty(exports, '__esModule', { value: true });
exports.libraryName = libraryName;
exports.normalizeLibraryPath = normalizeLibraryPath;
exports.migrateLibraryPath = migrateLibraryPath;
exports.getLibrary = getLibrary;
exports.resolveLibraryPath = resolveLibraryPath;
exports.libraryImportTemplate = libraryImportTemplate;
exports.resolveSubscriptionDownload = resolveSubscriptionDownload;
exports.resolveDownloadDirectory = resolveDownloadDirectory;
exports.resolveExtraDownloadDirectory = resolveExtraDownloadDirectory;
exports.previewLibraryPaths = previewLibraryPaths;
const path = require('node:path');
const util = require('./util');
const { badRequest } = util;
const DEFAULT_LIBRARY_LAYOUT = '${series}/Season ${season}';
const variable = /\$\{(name|series|season|downloadFolder)\}/g;
function libraryText(value) {
  return typeof value === 'string' ? value.trim() : '';
}
function libraryName(value) {
  let name = libraryText(value).replace(/[\\/:*?"<>|{}\u0000-\u001f]/g, '_').replace(/[.\s]+$/, '');
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) {name = `_${name}`;}
  return name;
}
function absoluteDirectory(value, label) {
  if (value.length > 800 || /[\u0000-\u001f{}]/.test(value) || !path.isAbsolute(value)) {
    throw badRequest(`${label}需要绝对路径，且不能含模板变量`);
  }
  const normalized = path.normalize(value);
  return normalized !== path.parse(normalized).root && normalized.endsWith(path.sep) ? normalized.slice(0, -1) : normalized;
}
function validateTemplate(template, label, download = false) {
  const plain = template.replace(variable, 'x');
  if (template.length > 800 || /[{}\u0000-\u001f]/.test(plain) || (!download && template.includes('${downloadFolder}'))) {
    const variables = download ? '${series}、${season}、${downloadFolder} 和兼容变量 ${name}' : '${series}、${season} 和兼容变量 ${name}';
    throw badRequest(`${label}支持的变量为 ${variables}`);
  }
  return plain;
}
function normalizeLibraryPath(input, existing) {
  const old = existing || {};
  const root = absoluteDirectory(libraryText(input.root ?? old.root), '媒体库根目录');
  const layout = libraryText(input.layout ?? old.layout ?? DEFAULT_LIBRARY_LAYOUT);
  const plainLayout = validateTemplate(layout, '存放布局');
  if (plainLayout && (/[<>:"|?*]/.test(plainLayout) || plainLayout.split(/[\\/]/).some((part) => !part || /[.\s]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))) {
    throw badRequest('存放布局应为媒体库目录下的相对路径');
  }
  return { root, layout: layout.replaceAll('${name}', '${series}') };
}
function migrateLibraryPath(entry) {
  if (entry.root) {return normalizeLibraryPath(entry);}
  const previous = libraryText(entry.path || entry.template);
  const start = previous.search(/[{}]/);
  if (start === -1) {return normalizeLibraryPath({ root: previous, layout: '' });}
  const separator = Math.max(previous.lastIndexOf('/', start), previous.lastIndexOf('\\', start));
  const root = previous.slice(0, separator + 1);
  let index = 0;
  const layout = previous.slice(separator + 1).replace(/\$?\{\{\s*(name|\d*)\s*\}\}|\$\{\s*(name|season|\d+)\s*\}/gi, (_, double, single) => {
    const key = (single ?? double ?? '').toLowerCase();
    if (key === 'name') {return '${series}';}
    if (key === 'season') {return '${season}';}
    return index++ === 0 ? '${series}' : '${season}';
  });
  return normalizeLibraryPath({ root, layout });
}
function getLibrary(paths, id) {
  const library = paths.find((entry) => entry.id === id && entry.root);
  if (!library) {throw badRequest('选中的媒体库不存在，请重新选择', 'MEDIA_LIBRARY_NOT_FOUND');}
  return library;
}
function expand(template, context, download = false) {
  if (!template) {return '';}
  validateTemplate(template, '目录模板', download);
  return template.replace(variable, (_, key) => {
    if (key !== 'season') {
      const series = libraryText(context.seriesName) || context.name;
      const folder = download && key !== 'series' ? (libraryText(context.downloadFolder) || series) : series;
      const value = libraryName(folder);
      if (!value) {throw badRequest(download && key !== 'series' ? '请填写下载子目录或系列目录名' : '请填写系列目录名');}
      return value;
    }
    const season = Number(context.season);
    if (!Number.isInteger(season) || season < 1 || season > 999) {throw badRequest('请填写 1–999 的季号以展开媒体库目录');}
    return String(season);
  });
}
function resolveLibraryPath(library, context) {
  const { root, layout } = normalizeLibraryPath(library);
  const folders = layout ? expand(layout, context).split(/[\\/]/) : [];
  return { path: path.join(root, ...folders), folders };
}
function libraryImportTemplate(library) {
  const { root, layout } = normalizeLibraryPath(library);
  return path.join(root, ...layout.split(/[\\/]/));
}
function resolveSubscriptionDownload(library, sub) {
  return resolveLibraryPath(library, {
    name: sub.name,
    seriesName: sub.seriesName,
    season: sub.librarySeason,
  }).path;
}
function resolveDownloadDirectory(directory, context) {
  return expand(directory, context, true);
}
function resolveExtraDownloadDirectory(directory, folder) {
  if (!folder) {return directory;}
  const unc = /^\/\/[^/]+\/[^/]/.test(directory);
  const joinPath = path.posix.isAbsolute(directory) && !unc ? path.posix : path.win32;
  if (!joinPath.isAbsolute(directory)) {throw badRequest('使用下载子目录名时，请填写绝对下载目录');}
  const name = libraryName(folder);
  if (!name) {throw badRequest('请填写有效的下载子目录名');}
  return joinPath.join(directory, name);
}
function previewLibraryPaths(library, context) {
  try {
    return { root: library.root, import: resolveLibraryPath(library, context) };
  } catch (error) {
    return { root: library.root, import: { error: error instanceof Error ? error.message : String(error) } };
  }
}
