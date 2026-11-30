import { esc, icon } from './ui.mjs';
import { openMediaDirectoryPicker } from './media-directory-picker.mjs';
import { defaultDownloadId, libraryOptions, previewLibraryFields } from './library-fields.mjs';
import { createMediaTools } from './media-tools.mjs';

const tools = {
  intake: ['本地入库', '把已有的番剧和字幕按季整理到媒体库，保留源目录和文件名。'],
  subtitles: ['导入字幕', '把外挂字幕配对到媒体库中已有的正片。'],
  rename: ['批量重命名', '在原目录中批量修改视频和字幕的文件名。'],
};

const PAGE_SIZE = 24;
const directoryLabels = { source: '源目录', library: '媒体库根目录' };
const kinds = { video: '正片', sub: '字幕', font: '字体' };
const statuses = {
  ready: ['待创建', 'accent'],
  linked: ['已创建', 'green'],
  existing: ['已入库', 'muted'],
  conflict: ['同名冲突', 'amber'],
  blocked: ['无法入库', 'red'],
  failed: ['失败', 'red'],
};

function treeHTML(fields, report, layout, selected) {
  const children = report?.folders || layout?.import?.folders || (selected ? [] : [fields.name.trim(), `Season ${fields.season || '1'}`]);
  const folders = [
    ['媒体库根目录', report?.library || selected?.root || fields.library.trim()],
    ...children.map((folder, i) => [selected ? '入库目录' : ['番剧目录', '季目录'][i], folder]),
  ];
  const error = layout?.error || layout?.import?.error;
  return `<ol class="media-tree">${folders.map(([label, value], index) => `
    <li style="--media-depth:${index}"><span class="media-tree-icon">${icon('folder', 17)}</span>
      <div><span>${label}</span><strong class="mono">${esc(value || '待填写')}</strong></div>
    </li>`).join('')}</ol>${error ? `<p class="media-review-empty">${esc(error)}</p>` : ''}`;
}

function viewHTML(fields, paths) {
  const libraries = libraryOptions(paths, fields.libraryId);
  return `
    <div id="media-intake" class="media-library">
      <div class="media-layout">
        <form id="media-library-form" class="media-panel" aria-labelledby="media-form-title">
          <h2 id="media-form-title">入库设置</h2>
          <fieldset class="media-fields">
            <div class="media-field">
              <label for="media-source">${directoryLabels.source}</label>
              <div class="media-directory-controls">
                <input class="input mono" id="media-source" name="source" value="${esc(fields.source)}" placeholder="/vol1/downloads/番剧" required maxlength="4096" spellcheck="false" aria-describedby="media-source-help">
                <button class="btn" type="button" data-media-browse="source" aria-haspopup="dialog" aria-label="浏览源目录">${icon('folder', 16)}浏览目录</button>
              </div>
              <small id="media-source-help">选择或粘贴单部番剧的一季路径，自动扫描子目录。</small>
              ${libraries ? `<select class="select" id="media-source-library" aria-label="从媒体库浏览源目录"><option value="">从媒体库浏览…</option>${libraryOptions(paths)}</select>` : ''}
            </div>
            ${libraries ? `<label class="media-field"><span>入库媒体库</span><select class="select" name="libraryId" id="media-library-selected"><option value="">自定义目录</option>${libraries}</select></label>` : ''}
            <div class="media-field" id="media-library-custom">
              <label for="media-library-root">${directoryLabels.library}</label>
              <div class="media-directory-controls">
                <input class="input mono" id="media-library-root" name="library" value="${esc(fields.library)}" placeholder="/vol1/media/动画" required maxlength="4096" spellcheck="false" aria-describedby="media-dest-help">
                <button class="btn" type="button" data-media-browse="library" aria-haspopup="dialog" aria-label="浏览媒体库根目录">${icon('folder', 16)}浏览目录</button>
              </div>
              <small id="media-dest-help">选择或粘贴已存在的目录，也可使用固定的媒体库预设。</small>
            </div>
            <div class="media-name-season">
              <label class="media-field"><span>番剧名称</span><input class="input" name="name" value="${esc(fields.name)}" placeholder="例如 葬送的芙莉莲" maxlength="120" required></label>
              <label class="media-field"><span>季号</span><input class="input" type="number" name="season" value="${esc(fields.season)}" min="1" max="999" step="1" required></label>
            </div>
            <div class="media-options">
              <label class="media-rename"><input type="checkbox" name="rename"${fields.rename ? ' checked' : ''}>按集数命名入库文件</label>
              <label class="media-offset"><span>集数偏移</span><input class="input" type="number" name="offset" value="${esc(fields.offset)}" min="-999" max="999" step="1" aria-describedby="media-offset-help"></label>
            </div>
            <small id="media-offset-help">例如源集数为 01–12，填 12 后按 13–24 整理。</small>
            <div class="media-form-action"><button class="btn btn-primary" type="submit">${icon('eye')}生成入库预览</button></div>
          </fieldset>
          <p class="media-error" role="alert" hidden></p>
        </form>

        <aside class="media-panel media-plan" aria-labelledby="media-tree-title">
          <h2 id="media-tree-title">目录结构</h2>
          <div id="media-tree"></div>
          <p class="media-plan-note">${icon('link', 16)}<span>源文件和目标目录需位于同一文件系统。fnOS 上请先为应用授权这两个目录。</span></p>
        </aside>
      </div>

      <section id="media-review" class="media-panel" aria-labelledby="media-review-title"></section>
    </div>`;
}

function reviewHTML(report, page, busy) {
  if (!report) {
    return `<h2 id="media-review-title">入库预览</h2><p class="media-review-empty" role="status">${busy ? '正在扫描源目录并检查目标路径…' : '生成预览后，这里会显示文件的新名称和冲突。'}</p>`;
  }
  const { rows, token, skipped, unmatchedSubtitles } = report;
  const counts = rows.reduce((all, row) => {
    all[row.status] = (all[row.status] || 0) + 1;
    return all;
  }, {});
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const hasVideo = rows.some((row) => row.kind === 'video');
  const visibleRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((row) => {
    const [label, color] = statuses[row.status];
    return `<tr>
      <td class="mono" data-label="源文件">${esc(row.source)}</td>
      <td class="mono" data-label="入库文件">${esc(row.target)}</td>
      <td data-label="状态"><strong class="text-${color}">${kinds[row.kind]} · ${label}</strong>${row.reason ? `<small>${esc(row.reason)}</small>` : ''}</td>
    </tr>`;
  }).join('');
  return `
    <div class="media-review-head">
      <div>
        <h2 id="media-review-title" tabindex="-1">${token ? '入库预览' : '入库结果'}</h2>
        <p class="media-target mono">${esc(report.destRoot)}</p>
      </div>
      ${token && hasVideo && counts.ready ? `<button class="btn btn-primary" type="button" data-media-apply${busy ? ' disabled' : ''}>${icon('link')}${busy ? '正在入库…' : `确认入库 ${counts.ready} 项`}</button>` : ''}
    </div>
    <p class="media-review-summary" role="status">
      <span>扫描 ${report.scanned} 个文件</span>
      <span>已配对字幕 ${rows.filter((row) => row.kind === 'sub').length} 份</span>
      ${Object.entries(statuses).filter(([key]) => counts[key]).map(([key, [label, color]]) => `<span class="text-${color}">${label} ${counts[key]}</span>`).join('')}
      ${skipped ? `<span>未纳入 ${skipped}</span>` : ''}
      ${unmatchedSubtitles ? `<span class="text-amber">${unmatchedSubtitles} 份字幕未匹配到正片</span>` : ''}
    </p>
    ${!hasVideo ? '<p class="media-review-empty">未识别到可入库的正片，请检查源目录中的视频和命名。</p>' : ''}
    ${rows.length ? `
      <table class="media-files">
        <thead><tr><th scope="col">源文件</th><th scope="col">入库文件</th><th scope="col">状态</th></tr></thead>
        <tbody>${visibleRows}</tbody>
      </table>` : ''}
    ${totalPages > 1 ? `<div class="media-pagination" aria-label="文件预览分页">
      <button class="btn btn-sm" type="button" data-media-page="-1"${page === 1 ? ' disabled' : ''}>上一页</button>
      <span>${page} / ${totalPages} 页</span>
      <button class="btn btn-sm" type="button" data-media-page="1"${page === totalPages ? ' disabled' : ''}>下一页</button>
    </div>` : ''}`;
}

export function createMediaLibrary(api, modal) {
  const mountTools = createMediaTools(api, modal);
  let active = 'intake';
  let fields = { source: '', library: '', libraryId: '', name: '', season: '1', offset: '0', rename: true };
  let report = null;
  let layout = null;
  let busy = false;
  let error = '';
  let page = 1;
  let panel;
  let libraries = [];

  function drawTree() {
    panel.querySelector('#media-tree').innerHTML = treeHTML(fields, report, layout, libraries.find((entry) => entry.id === fields.libraryId));
  }

  function updateLayout(form) {
    layout = null;
    drawTree();
    const { libraryId, name, season } = fields;
    previewLibraryFields(form, api, { libraryId, name, season }, (result) => {
      layout = result;
      drawTree();
    });
  }

  function update() {
    if (!panel?.isConnected) return;
    drawTree();
    panel.querySelector('#media-library-custom').hidden = !!fields.libraryId;
    panel.querySelector('#media-library-root').required = !fields.libraryId;
    panel.querySelector('fieldset').disabled = busy;
    panel.querySelector('#media-review').innerHTML = reviewHTML(report, page, busy);
    const message = panel.querySelector('.media-error');
    message.hidden = !error;
    message.textContent = error;
  }

  async function run(action) {
    if (busy || (action === 'apply' && !report?.token)) return;
    const token = report?.token;
    if (action === 'preview') report = null;
    page = 1;
    busy = true;
    error = '';
    update();
    try {
      report = await api(`media-library/${action}`, { method: 'POST', body: { ...fields, token } });
    } catch (e) {
      report = null;
      error = e.message;
    } finally {
      busy = false;
      update();
      if (panel?.isConnected) {
        if (report) panel.querySelector('#media-review-title').focus();
        else if (error) panel.querySelector('button[type="submit"]').focus();
      }
    }
  }

  function mountIntake(root, paths) {
    libraries = paths.filter((entry) => entry.root);
    if (fields.libraryId && !libraries.some((entry) => entry.id === fields.libraryId)) {
      fields.libraryId = '';
      report = null;
    }
    root.innerHTML = viewHTML(fields, paths);
    panel = root.querySelector('#media-intake');
    const form = panel.querySelector('form');
    function readFields() {
      const data = new FormData(form);
      fields = { libraryId: '', ...Object.fromEntries(data), rename: data.has('rename') };
    }
    form.addEventListener('input', () => {
      readFields();
      report = null;
      error = '';
      update();
      updateLayout(form);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (busy) return;
      readFields();
      run('preview');
    });
    function browse(key, opener, start) {
      const input = form.elements.namedItem(key);
      openMediaDirectoryPicker(api, modal, {
        label: directoryLabels[key],
        start: start || input.value,
        opener,
        onSelect: (path) => {
          if (input.value === path) return;
          input.value = path;
          input.dispatchEvent(new Event('input', { bubbles: true }));
        },
      });
    }
    form.querySelector('#media-source-library')?.addEventListener('change', (event) => {
      const library = libraries.find((entry) => entry.id === event.target.value);
      event.target.value = '';
      if (!busy && library) browse('source', event.target, library.root);
    });
    panel.addEventListener('click', (event) => {
      const opener = event.target.closest('[data-media-browse]');
      if (opener && !busy) browse(opener.dataset.mediaBrowse, opener);
      if (event.target.closest('[data-media-apply]')) run('apply');
      const button = event.target.closest('[data-media-page]');
      if (button) {
        page += Number(button.dataset.mediaPage);
        update();
        const next = panel.querySelector(`[data-media-page="${button.dataset.mediaPage}"]:not(:disabled)`);
        (next || panel.querySelector('[data-media-page]:not(:disabled)'))?.focus();
      }
    });
    update();
    updateLayout(form);
  }

  function mount(root, getPaths) {
    const paths = getPaths();
    const downloadOptions = libraryOptions(paths, defaultDownloadId(paths));
    root.innerHTML = `<div id="media-library" class="media-library">
      <header class="media-heading"><h1 class="page-title">管理媒体库</h1><p class="page-sub">${tools[active][1]}</p></header>
      <form class="media-panel field" id="default-download-form">
        <label class="field-label" for="media-default-download">默认下载目录</label>
        <div class="input-group">
          <select class="select" id="media-default-download"><option value="">qBittorrent 默认目录</option>${downloadOptions}</select>
          <button class="btn" type="submit"${downloadOptions ? '' : ' disabled'}>保存</button>
        </div>
      </form>
      <div class="seg media-tool-tabs" role="group" aria-label="媒体库工具">
        ${Object.entries(tools).map(([key, [label]]) => `<button class="seg-btn${key === active ? ' active' : ''}" type="button" data-library-tool="${key}" aria-pressed="${key === active}">${label}</button>`).join('')}
      </div>
      <div class="media-library" id="media-tool-content"></div>
    </div>`;
    const host = root.querySelector('#media-tool-content');
    if (active === 'intake') mountIntake(host, paths);
    else mountTools(host, active, paths);
    root.querySelector('.media-tool-tabs').addEventListener('click', (event) => {
      const next = event.target.closest('[data-library-tool]')?.dataset.libraryTool;
      if (!next || next === active) return;
      active = next;
      mount(root, getPaths);
      root.querySelector(`[data-library-tool="${active}"]`).focus({ preventScroll: true });
    });
  }

  return { mount };
}
