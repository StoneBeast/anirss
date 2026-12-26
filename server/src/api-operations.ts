import path = require('node:path');
import media = require('./media-library');
import tools = require('./media-tools');
import util = require('./util');
import { getLibrary, normalizeLibraryPath, migrateLibraryPath, previewLibraryPaths, resolveSubscriptionDownload } from './library-paths';
import type { Store } from './store';
import type engineModule = require('./engine');
import type { LibraryEntry, StoreData } from './store-model';

const { browseMediaDirectories, previewMediaLibrary, applyMediaLibrary } = media;
const { runMediaTool } = tools;
const { uid, nowMs, httpError, badRequest, normalizeBaseUrl, composeUrl, ALLOW_CUSTOM_BASES } = util;
type Base = StoreData['bases'][number];
type Body = Record<string, unknown> & { libraryId?: string; root?: unknown; name?: string };

export function createApiOperations(store: Store, engine: InstanceType<typeof engineModule.Engine>, isFnos: boolean) {
  function normalizeBaseBody(body: Body, existing: Base | null) {
    const src = body || {};
    const name = String(src.name !== undefined ? src.name : existing ? existing.name : '').trim();
    const url = normalizeBaseUrl(src.url !== undefined ? src.url : existing ? existing.url : '');
    const note = String(src.note !== undefined ? src.note : existing ? existing.note : '').trim().slice(0, 300);
    if (!name) throw badRequest('请填写站点名称', 'EMPTY_BASE_NAME');
    if (name.length > 60) throw badRequest('站点名称不能超过 60 个字符', 'BASE_NAME_TOO_LONG');
    if (!url) throw badRequest('请填写站点基础地址', 'EMPTY_BASE_URL');
    return { name, url, note };
  }

  function requireCustomBases() {
    if (!ALLOW_CUSTOM_BASES) {
      throw httpError(403, '站点为应用内置（蜜柑计划 / 蜜柑计划(境外)），暂不支持添加、修改或删除', 'BASES_BUILTIN');
    }
  }

  function createBase(body: Body) {
    const norm = normalizeBaseBody(body, null);
    const item = { id: uid('b_'), ...norm, createdAt: nowMs() };
    engine.data.bases.push(item);
    store.save();
    engine.log('info', `新增站点「${item.name}」：${item.url}`);
    return item;
  }

  function findBase(id: string) {
    const base = engine.data.bases.find((b) => b.id === id);
    if (!base) throw httpError(404, '站点不存在', 'BASE_NOT_FOUND');
    return base;
  }

  function deleteBase(base: Base) {
    const { id } = base;
    const used = engine.data.subs.filter((s) => s.baseId === id).length;
    if (used > 0) {
      throw httpError(409, `有 ${used} 个追番正在使用该站点，请先修改或删除这些追番`, 'BASE_IN_USE');
    }
    engine.data.bases = engine.data.bases.filter((b) => b.id !== id);
    store.save();
    engine.log('info', `删除站点「${base.name}」`);
  }

  function updateBase(base: Base, body: Body) {
    const id = base.id;
    const norm = normalizeBaseBody(body, base);
    const urlChanged = norm.url !== base.url;
    Object.assign(base, norm);
    let affected = 0;
    if (urlChanged) {
      for (const sub of engine.data.subs) {
        if (sub.baseId === id && sub.path && !/^https?:\/\//i.test(sub.path)) {
          sub.url = composeUrl(base.url, sub.path);
          sub.needsSeed = true;
          sub.lastCheck = null;
          sub.updatedAt = nowMs();
          engine.cache.delete(sub.id);
          affected++;
        }
      }
    }
    store.save();
    engine.log('info', `更新站点「${base.name}」${affected ? `，同步 ${affected} 个追番地址` : ''}`);
    return { ok: true, base, affected };
  }

  function findPath(id: string) {
    const item = engine.data.paths.find((p) => p.id === id);
    if (!item) throw httpError(404, '媒体库预设不存在', 'PATH_NOT_FOUND');
    return item;
  }

  function updatePath(item: LibraryEntry, body: Body) {
    const { id } = item;
    const norm = normalizePathBody(body, item);
    if (norm.layout !== item.layout || norm.root !== item.root) {
      for (const sub of engine.data.subs.filter((s) => s.libraryId === id && !s.savePath)) {
        try {
          resolveSubscriptionDownload(norm, sub);
        } catch (error) {
          throw badRequest(`追番「${sub.name}」无法使用修改后的下载目录。${(error as Error).message}`);
        }
      }
    }
    Object.assign(item, norm);
    delete item.path;
    store.save();
    return item;
  }

  function deletePath(item: LibraryEntry) {
    const { id } = item;
    if (item.root && engine.data.subs.some((sub) => sub.libraryId === id)) {
      throw httpError(409, '还有追番正在使用这个媒体库，请先调整相关追番的设置', 'MEDIA_LIBRARY_IN_USE');
    }
    engine.data.paths = engine.data.paths.filter((p) => p.id !== id);
    store.save();
  }

  function createPath(body: Body) {
    const norm = normalizePathBody(body, null);
    const item = { id: uid('p_'), ...norm, isDefault: false, createdAt: nowMs() };
    engine.data.paths.push(item);
    store.save();
    engine.log('info', `新增媒体库预设「${item.name}」：${item.root}`);
    return item;
  }

  function setDefaultDownload({ libraryId }: Body) {
    if (typeof libraryId !== 'string') throw badRequest('请选择默认下载目录');
    if (libraryId) getLibrary(engine.data.paths, libraryId);
    for (const preset of engine.data.paths) preset.isDefault = preset.id === libraryId;
    store.save();
    return { libraryId };
  }

  function normalizePathBody(body: Body, existing: LibraryEntry | null) {
    const src = body || {};
    const name = String(src.name !== undefined ? src.name : existing ? existing.name : '').trim();
    if (!name) throw badRequest('请填写媒体库预设名称', 'EMPTY_PATH_NAME');
    if (name.length > 60) throw badRequest('媒体库预设名称不能超过 60 个字符', 'PATH_NAME_TOO_LONG');
    const directory = src.root === undefined && src.path !== undefined
      ? migrateLibraryPath(src)
      : normalizeLibraryPath(src, existing ?? undefined);
    return { name, ...directory };
  }

  function manageMediaTool(action: Parameters<typeof runMediaTool>[0], apply: boolean, body: Body) {
    const library = body.libraryId ? getLibrary(engine.data.paths, body.libraryId) : null;
    return runMediaTool(action, apply, body, engine.extras.publicHardlinkConfig(), library);
  }

  function manageMediaLibrary(body: Body, apply: boolean) {
    const config = engine.extras.publicHardlinkConfig();
    const manage = apply ? applyMediaLibrary : previewMediaLibrary;
    const library = body?.libraryId ? getLibrary(engine.data.paths, body.libraryId) : null;
    return manage(body, config, library);
  }

  function resolveMediaPaths(body: Body) {
    return previewLibraryPaths(getLibrary(engine.data.paths, body?.libraryId ?? ''), body);
  }

  function listMediaDirectories(body: Body) {
    const authorizedPaths = isFnos ? (process.env.TRIM_DATA_ACCESSIBLE_PATHS || '').split(path.delimiter).filter(Boolean) : null;
    return browseMediaDirectories(body?.path ?? '', authorizedPaths);
  }

  function readPublicSubs() {
    return engine.data.subs.map((sub) => engine.publicSub(sub));
  }

  return {
    requireCustomBases,
    createBase,
    findBase,
    deleteBase,
    updateBase,
    findPath,
    updatePath,
    deletePath,
    createPath,
    setDefaultDownload,
    manageMediaTool,
    manageMediaLibrary,
    resolveMediaPaths,
    listMediaDirectories,
    readPublicSubs,
  };
}
