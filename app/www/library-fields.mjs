import { esc } from './ui.mjs';

export function libraryOptions(paths, selected) {
  return paths.filter((entry) => entry.root).map((entry) =>
    `<option value="${esc(entry.id)}"${entry.id === selected ? ' selected' : ''}>${esc(entry.name)}</option>`,
  ).join('');
}

const pending = new WeakMap();

export function previewLibraryFields(form, api, context, show) {
  clearTimeout(pending.get(form)?.timer);
  pending.delete(form);
  if (!context.libraryId) return;
  const next = {};
  pending.set(form, next);
  next.timer = setTimeout(async () => {
    try {
      const result = await api('media-library/resolve', { method: 'POST', body: context });
      if (form.isConnected && !form.closest('[inert]') && pending.get(form) === next) show(result);
    } catch (error) {
      if (form.isConnected && !form.closest('[inert]') && pending.get(form) === next) show({ error: error.message });
    }
  }, 150);
}

export function downloadPathLabel(result) {
  return result?.error || result?.path || 'qBittorrent 默认下载目录';
}
