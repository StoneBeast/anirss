import { esc } from './ui.mjs';

export function libraryOptions(paths, selected) {
  return paths.filter((entry) => entry.root).map((entry) =>
    `<option value="${esc(entry.id)}"${entry.id === selected ? ' selected' : ''}>${esc(entry.name)}</option>`,
  ).join('');
}

export function defaultDownloadId(paths) {
  return paths.find((entry) => entry.root && entry.isDefault)?.id || '';
}

export function seriesOptions(data) {
  const names = new Set([
    ...data.subs.map((sub) => sub.seriesName || sub.name),
    ...data.extras.map((extra) => extra.seriesName),
  ].filter(Boolean));
  return Array.from(names).sort((a, b) => a.localeCompare(b)).map((name) => `<option value="${esc(name)}"></option>`).join('');
}

const pending = new WeakMap();

function previewPaths(form, api, endpoint, context, show) {
  clearTimeout(pending.get(form)?.timer);
  pending.delete(form);
  if (!context) return;
  const next = {};
  pending.set(form, next);
  next.timer = setTimeout(async () => {
    try {
      const result = await api(endpoint, { method: 'POST', body: context });
      if (form.isConnected && pending.get(form) === next) show(result);
    } catch (error) {
      if (form.isConnected && pending.get(form) === next) show({ error: error.message });
    }
  }, 150);
}

export function previewLibraryFields(form, api, context, show) {
  previewPaths(form, api, 'media-library/resolve', context.libraryId ? context : null, show);
}

export function previewExtraPaths(form, api, context, show) {
  previewPaths(form, api, 'extras/preview-paths', context, show);
}

export function downloadPathLabel(result) {
  return result?.error || result?.path || 'qBittorrent 默认下载目录';
}
