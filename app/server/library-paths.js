'use strict';

const path = require('node:path');
const { badRequest } = require('./util');

const DEFAULT_LIBRARY_LAYOUT = '${name}/Season ${season}';
const variable = /\$\{(name|season)\}/g;

function libraryText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function libraryName(value) {
  let name = libraryText(value).replace(/[\\/:*?"<>|{}\u0000-\u001f]/g, '_').replace(/[.\s]+$/, '');
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = `_${name}`;
  return name;
}

function absoluteDirectory(value, label) {
  if (value.length > 800 || /[\u0000-\u001f{}]/.test(value) || !path.isAbsolute(value)) {
    throw badRequest(`${label}需要绝对路径，且不能含模板变量`);
  }
  return path.normalize(value);
}

function validateTemplate(template, label) {
  const plain = template.replace(variable, 'x');
  if (template.length > 800 || /[{}\u0000-\u001f]/.test(plain)) {
    throw badRequest(`${label}只支持 ${'${name}'} 和 ${'${season}'} 两种变量`);
  }
  return plain;
}

function normalizeLibraryPath(input, existing) {
  const old = existing || {};
  const root = absoluteDirectory(libraryText(input.root ?? old.root), '媒体库根目录');
  const layout = libraryText(input.layout ?? old.layout ?? DEFAULT_LIBRARY_LAYOUT);
  const downloadDir = libraryText(input.downloadDir ?? old.downloadDir);
  const plainLayout = validateTemplate(layout, '入库规则');
  if (plainLayout && (/[<>:"|?*]/.test(plainLayout) || plainLayout.split(/[\\/]/).some((part) => !part || /[.\s]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))) {
    throw badRequest('入库规则应为媒体库根目录下的相对目录');
  }
  if (downloadDir) {
    const sample = validateTemplate(downloadDir, '下载目录');
    if (!path.posix.isAbsolute(sample) && !path.win32.isAbsolute(sample)) throw badRequest('关联下载目录需要绝对路径');
  }
  return { path: root, root, layout, downloadDir };
}

function getLibrary(paths, id) {
  const library = paths.find((entry) => entry.id === id && entry.root);
  if (!library) throw badRequest('选中的媒体库不存在，请重新选择', 'MEDIA_LIBRARY_NOT_FOUND');
  return library;
}

function expand(template, context) {
  if (!template) return '';
  validateTemplate(template, '目录模板');
  return template.replace(variable, (_, key) => {
    if (key === 'name') {
      const name = libraryName(context.name);
      if (!name) throw badRequest('请填写番剧名称以展开媒体库目录');
      return name;
    }
    const season = Number(context.season);
    if (!Number.isInteger(season) || season < 1 || season > 999) throw badRequest('请填写 1–999 的季号以展开媒体库目录');
    return String(season);
  });
}

function resolveLibraryPath(library, usage, context) {
  const { root, layout, downloadDir } = normalizeLibraryPath(library);
  if (usage === 'download') return { path: expand(downloadDir, context) };
  const folders = layout ? expand(layout, context).split(/[\\/]/) : [];
  return { path: path.join(root, ...folders), folders };
}

function previewLibraryPaths(library, context) {
  const result = { root: library.root };
  for (const usage of ['download', 'import']) {
    try {
      result[usage] = resolveLibraryPath(library, usage, context);
    } catch (error) {
      result[usage] = { error: error.message };
    }
  }
  return result;
}

module.exports = { normalizeLibraryPath, getLibrary, resolveLibraryPath, previewLibraryPaths };
