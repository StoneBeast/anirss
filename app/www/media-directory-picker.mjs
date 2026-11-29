import { esc, icon } from './ui.mjs';

export function openMediaDirectoryPicker(api, modal, { label, start, opener, onSelect }) {
  const layer = modal.openModal(`
    <div class="modal-backdrop" data-backdrop="modal">
      <div class="modal media-picker" role="dialog" aria-modal="true" aria-labelledby="media-picker-title">
        <div class="modal-head">
          <div>
            <h2 class="modal-title" id="media-picker-title">选择${esc(label)}</h2>
            <p class="modal-sub">浏览 AniRSS 所在设备上的目录。</p>
          </div>
          <button class="icon-btn modal-close" type="button" data-action="close-modal" aria-label="关闭">${icon('x')}</button>
        </div>
        <div class="modal-body">
          <div class="media-picker-location">
            <button class="btn btn-sm" type="button" data-picker-up disabled>上一级</button>
            <p class="mono" data-picker-location tabindex="-1">设备目录</p>
          </div>
          <p class="media-picker-message" role="status"></p>
          <div class="media-picker-folders" aria-label="子目录" aria-busy="true"></div>
        </div>
        <div class="modal-foot">
          <button class="btn" type="button" data-action="close-modal">取消</button>
          <button class="btn btn-primary" type="button" data-picker-confirm disabled>选择当前目录</button>
        </div>
      </div>
    </div>`, 'media-directory', { returnFocus: opener });
  if (!layer) return;

  const up = layer.querySelector('[data-picker-up]');
  const current = layer.querySelector('[data-picker-location]');
  const message = layer.querySelector('.media-picker-message');
  const folders = layer.querySelector('.media-picker-folders');
  const confirm = layer.querySelector('[data-picker-confirm]');
  let snapshot;
  let loading = false;

  const browse = (path) => api('media-library/directories', { method: 'POST', body: { path } });
  const rootLabel = () => snapshot?.authorized ? '已授权目录' : '设备目录';

  async function load(path, initial = false) {
    loading = true;
    up.disabled = confirm.disabled = true;
    folders.inert = true;
    folders.setAttribute('aria-busy', 'true');
    message.textContent = '正在读取目录…';
    let note = '';
    try {
      snapshot = await browse(path);
    } catch (error) {
      note = error.message;
      if (initial && path) {
        try {
          snapshot = await browse('');
          note = `${note}。已返回${rootLabel()}。`;
        } catch (fallbackError) {
          note = fallbackError.message;
        }
      }
    }
    if (!layer.isConnected || layer.inert) return;
    loading = false;
    folders.inert = false;
    current.textContent = snapshot?.current || rootLabel();
    up.disabled = snapshot?.parent == null;
    up.textContent = snapshot?.authorized && snapshot.parent === '' ? '已授权目录' : '上一级';
    confirm.disabled = !snapshot?.current;
    message.textContent = note;
    folders.setAttribute('aria-busy', 'false');
    const authorizedList = snapshot?.authorized && !snapshot.current;
    if (snapshot?.directories.length) {
      folders.innerHTML = snapshot.directories.map((folder) => `
        <button class="media-picker-folder" type="button" data-picker-path="${esc(folder.path)}">
          ${icon('folder', 17)}<span>${esc(folder.name)}${authorizedList ? `<small class="mono">${esc(folder.path)}</small>` : ''}</span>${icon('chevron-right', 15)}
        </button>`).join('');
    } else {
      const empty = authorizedList ? '暂无可浏览的授权目录。请在 fnOS「应用设置 → 访问权限」为 AniRSS 授权目录，也可在表单中直接粘贴绝对路径。' : '这个目录下没有子目录。';
      folders.innerHTML = snapshot ? `<p class="media-picker-empty">${empty}</p>` : '';
    }
    folders.scrollTop = 0;
    if (!initial) current.focus({ preventScroll: true });
  }

  layer.addEventListener('click', (event) => {
    if (loading) return;
    const item = event.target.closest('[data-picker-path]');
    if (item) load(item.dataset.pickerPath);
    if (event.target.closest('[data-picker-up]') && snapshot?.parent != null) load(snapshot.parent);
    if (event.target.closest('[data-picker-confirm]') && snapshot?.current) {
      onSelect(snapshot.current);
      modal.closeModal();
    }
  });
  layer.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const buttons = layer.querySelectorAll('button:not(:disabled)');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey ? (event.target === first || event.target === current) : event.target === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  });

  layer.querySelector('.modal-close').focus({ preventScroll: true });
  load(start.trim(), true);
}
