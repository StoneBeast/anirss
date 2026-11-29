import { esc, icon } from './ui.mjs';
import { libraryOptions } from './library-fields.mjs';
import { openMediaDirectoryPicker } from './media-directory-picker.mjs';

const PAGE_SIZE = 24;
const REGEX_PREVIEW_DELAY = 350;
const labels = {
  ready: ['待执行', 'accent'], done: ['已完成', 'green'], skipped: ['已跳过', 'muted'],
  conflict: ['冲突', 'amber'], failed: ['失败', 'red'],
};

function directoryInput(id, name, label, value) {
  return `<div class="media-field" data-tool-field="${id}"><label for="${id}">${label}</label>
    <div class="media-directory-controls"><input class="input mono" id="${id}" name="${name}" value="${esc(value)}" spellcheck="false" placeholder="填写绝对路径">
    <button class="btn" type="button" data-tool-browse="${id}" aria-haspopup="dialog">${icon('folder', 16)}浏览目录</button></div></div>`;
}

function toolHTML(mode, state, paths) {
  const subtitles = mode === 'subtitles';
  const f = state.fields;
  const options = libraryOptions(paths, f.libraryId);
  return `<form class="media-panel" id="media-tool-form">
    <h2>${subtitles ? '导入字幕' : '批量重命名'}</h2>
    <fieldset class="media-fields">
      ${options ? `<label class="media-field"><span>目录来源</span><select class="select" name="libraryId"><option value="">自定义目录</option>${options}</select></label>` : ''}
      ${directoryInput('media-tool-target', 'target', subtitles ? '已有正片的目录' : '要重命名的目录', f.target)}
      <small>处理所选目录当前层的文件。</small>
      ${subtitles ? `<label class="media-field"><span>字幕来源</span><select class="select" name="sourceMode"><option value="upload">上传字幕或压缩包</option><option value="folder"${f.sourceMode === 'folder' ? ' selected' : ''}>设备目录</option></select></label>
        <label class="media-field" id="media-tool-upload"><span>字幕文件</span><input class="input" type="file" id="media-tool-files" accept=".ass,.srt,.ssa,.vtt,.sup,.zip,.tar,.gz,.tgz" multiple><small>支持 ASS、SRT、SSA、VTT、SUP 和 ZIP/TAR，上传合计不超过 8 MiB。</small><small id="media-tool-file-count"></small></label>
        ${directoryInput('media-tool-source', 'source', '字幕来源目录', f.source)}
        <label class="media-field"><span>字幕集数偏移</span><input class="input" name="subtitleOffset" type="number" min="-999" max="999" value="${esc(f.subtitleOffset)}"><small>字幕编号 01 对应正片 13 时填 12。</small></label>`
        : `<label class="media-field"><span>改名规则</span><select class="select" name="rule"><option value="episode">按集数命名</option><option value="replace"${f.rule === 'replace' ? ' selected' : ''}>查找并替换文字</option><option value="regex"${f.rule === 'regex' ? ' selected' : ''}>正则表达式</option></select></label>
      <div class="media-tool-pair" id="media-tool-replacement">
        <label class="media-field"><span>查找</span><input class="input" name="find" value="${esc(f.find)}" maxlength="240" spellcheck="false" aria-describedby="media-tool-regex-error"></label>
        <label class="media-field"><span>替换为</span><input class="input" name="replacement" value="${esc(f.replacement)}" maxlength="240" spellcheck="false" placeholder="留空即删除匹配内容"></label>
      </div>
      <div class="media-field" id="media-tool-regex" hidden>
        <div class="media-error" id="media-tool-regex-error" role="alert" hidden></div>
        <label for="media-tool-regex-part">应用于</label>
        <select class="select" id="media-tool-regex-part" name="part">
          <option value="name">仅文件名</option>
          <option value="extension"${f.part === 'extension' ? ' selected' : ''}>仅扩展名</option>
          <option value="full"${f.part === 'full' ? ' selected' : ''}>文件名和扩展名</option>
        </select>
        <div class="media-options">
          <label class="media-rename"><input type="checkbox" name="matchAll"${f.matchAll ? ' checked' : ''}>替换所有匹配项</label>
          <label class="media-rename"><input type="checkbox" name="caseSensitive"${f.caseSensitive ? ' checked' : ''}>区分大小写</label>
        </div>
        <small>输入后自动更新预览。替换支持 <code>$1</code>、<code>$2</code> 等捕获组。扩展名匹配范围不含前导点。</small>
      </div>
      <label class="media-field" id="media-tool-offset"><span>集数偏移</span><input class="input" name="offset" type="number" min="-999" max="999" value="${esc(f.offset)}"><small>沿用全局入库命名模板，匹配到的字幕会随正片改名。</small></label>`}
      <div class="media-name-season" id="media-tool-episode">
        <label class="media-field"><span>番剧名称</span><input class="input" name="name" value="${esc(f.name)}" maxlength="120"></label>
        <label class="media-field"><span>季号</span><input class="input" name="season" type="number" min="1" max="999" value="${esc(f.season)}"></label>
      </div>
      <div class="media-form-action"><button class="btn btn-primary" type="submit">${icon('eye')}生成预览</button></div>
    </fieldset>
    <p class="media-error" role="alert" hidden></p>
  </form><section class="media-panel" id="media-tool-report"></section>`;
}

function reviewHTML(state, mode) {
  const { report, page, busy, previewing } = state;
  if (!report) return `<h2>预览</h2><p class="media-review-empty" role="status">${busy || previewing ? '正在扫描并检查文件…' : '生成预览后可核对文件名和冲突。'}</p>`;
  const ready = report.rows.filter((row) => row.status === 'ready').length;
  const pages = Math.max(1, Math.ceil(report.rows.length / PAGE_SIZE));
  const table = report.rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((row) => {
    const [label, color] = labels[row.status];
    return `<tr><td class="mono" data-label="源文件">${esc(row.source)}</td><td class="mono" data-label="目标名称">${esc(row.target || '—')}</td>
      <td data-label="状态"><strong class="text-${color}">${label}</strong>${row.reason ? `<small>${esc(row.reason)}</small>` : ''}</td></tr>`;
  }).join('');
  return `<div class="media-review-head"><div><h2 tabindex="-1">${report.token ? '预览' : '执行结果'}</h2><p class="media-target mono">${esc(report.directory)}</p></div>
    ${report.token && ready ? `<button class="btn btn-primary" type="button" data-tool-apply${busy ? ' disabled' : ''}>${busy ? '正在执行…' : `确认${mode === 'subtitles' ? '导入' : '重命名'} ${ready} 项`}</button>` : ''}</div>
    <p class="media-review-summary" role="status">${Object.entries(labels).map(([status, [label]]) => {
      const count = report.rows.filter((row) => row.status === status).length;
      return count ? `<span>${label} ${count} 项</span>` : '';
    }).join('')}</p>
    ${table ? `<table class="media-files"><thead><tr><th>源文件</th><th>目标名称</th><th>状态</th></tr></thead><tbody>${table}</tbody></table>` : '<p class="media-review-empty">此目录没有可处理的文件。</p>'}
    ${pages > 1 ? `<div class="media-pagination"><button class="btn btn-sm" type="button" data-tool-page="-1"${page === 1 ? ' disabled' : ''}>上一页</button><span>${page} / ${pages} 页</span><button class="btn btn-sm" type="button" data-tool-page="1"${page === pages ? ' disabled' : ''}>下一页</button></div>` : ''}`;
}

function asUpload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`无法读取 ${file.name}`));
    reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(',')[1] });
    reader.readAsDataURL(file);
  });
}

export function createMediaTools(api, modal) {
  const drafts = new Map();
  return function mountTools(panel, mode, paths) {
    if (!drafts.has(mode)) {
      drafts.set(mode, {
        fields: { libraryId: '', target: '', source: '', name: '', season: '1', sourceMode: 'upload', subtitleOffset: '0', rule: 'episode', find: '', replacement: '', offset: '0', part: 'name', matchAll: false, caseSensitive: false },
        files: [], busy: false, report: null, page: 1, error: '', syntaxError: '', revision: 0,
      });
    }
    const state = drafts.get(mode);
    if (state.fields.libraryId && !paths.some((entry) => entry.id === state.fields.libraryId && entry.root)) {
      state.fields.libraryId = '';
      state.report = null;
      state.revision++;
      state.previewing = false;
    }
    panel.innerHTML = toolHTML(mode, state, paths);
    const form = panel.querySelector('#media-tool-form');
    const subtitles = mode === 'subtitles';
    const output = panel.querySelector('#media-tool-report');
    const field = (id) => form.querySelector(`#${id}`);
    function draw() {
      if (!panel.isConnected) return;
      const f = state.fields;
      const replace = !subtitles && f.rule !== 'episode';
      const folder = f.sourceMode === 'folder';
      panel.classList.toggle('media-tool-live', !subtitles && f.rule === 'regex');
      form.querySelector('fieldset').disabled = state.busy;
      form.querySelector('[data-tool-field="media-tool-target"]').hidden = !!f.libraryId;
      field('media-tool-target').required = !f.libraryId;
      field('media-tool-episode').hidden = !f.libraryId && (subtitles || replace);
      if (subtitles) {
        field('media-tool-upload').hidden = folder;
        form.querySelector('[data-tool-field="media-tool-source"]').hidden = !folder;
        field('media-tool-source').required = folder;
        field('media-tool-file-count').textContent = state.files.length ? `已选 ${state.files.length} 个文件` : '';
      } else {
        field('media-tool-replacement').hidden = !replace;
        field('media-tool-regex').hidden = f.rule !== 'regex';
        field('media-tool-offset').hidden = replace;
        const syntax = field('media-tool-regex-error');
        syntax.hidden = !state.syntaxError;
        syntax.textContent = state.syntaxError;
        form.elements.find.setAttribute('aria-invalid', String(!!state.syntaxError));
        form.elements.find.required = replace;
        form.elements.find.classList.toggle('mono', f.rule === 'regex');
        form.elements.replacement.classList.toggle('mono', f.rule === 'regex');
      }
      const error = form.querySelector('p.media-error');
      error.hidden = !state.error;
      error.textContent = state.error;
      output.innerHTML = reviewHTML(state, mode);
    }
    state.draw = draw;
    async function livePreview(request) {
      if (request.revision !== state.revision || state.busy) return;
      if (state.inFlight) {
        state.queued = request;
        return;
      }
      state.inFlight = true;
      try {
        const result = await api('media-library/rename/preview', { method: 'POST', body: request.fields });
        if (request.revision === state.revision) state.report = result;
      } catch (error) {
        if (request.revision === state.revision) state.error = error.message;
      } finally {
        state.inFlight = false;
        if (request.revision === state.revision) {
          state.previewing = false;
          state.draw();
        }
        const queued = state.queued;
        state.queued = null;
        if (queued) livePreview(queued);
      }
    }
    function read(delay = REGEX_PREVIEW_DELAY) {
      if (state.busy) return;
      const data = new FormData(form);
      state.fields = { ...state.fields, ...Object.fromEntries(data), matchAll: data.has('matchAll'), caseSensitive: data.has('caseSensitive') };
      clearTimeout(state.timer);
      state.revision++;
      state.report = null;
      state.error = '';
      state.syntaxError = '';
      state.previewing = false;
      state.page = 1;
      const f = state.fields;
      if (!subtitles && f.rule === 'regex' && f.find) {
        try {
          new RegExp(f.find, 'u');
        } catch (error) {
          state.syntaxError = `正则表达式无效：${error.message}`;
        }
        if (!state.syntaxError && (f.target.trim() || f.libraryId)) {
          state.previewing = true;
          const request = { revision: state.revision, fields: { ...f } };
          state.timer = setTimeout(() => livePreview(request), delay);
        }
      }
      draw();
    }
    async function run(apply) {
      if (state.busy || (apply && !state.report?.token)) return;
      const token = state.report?.token;
      state.busy = true;
      state.error = '';
      state.page = 1;
      if (!apply) state.report = null;
      draw();
      try {
        const body = { ...state.fields, token };
        if (subtitles && body.sourceMode === 'upload') {
          if (!state.files.length) throw new Error('请选择要导入的字幕文件');
          if (state.files.length > 100 || state.files.reduce((n, file) => n + file.size, 0) > 8 * 1024 * 1024) throw new Error('最多选择 100 个文件，合计不超过 8 MiB');
          body.source = '';
          body.files = await Promise.all(state.files.map(asUpload));
        }
        state.report = await api(`media-library/${mode}/${apply ? 'apply' : 'preview'}`, { method: 'POST', body });
      } catch (error) {
        state.report = null;
        state.error = error.message;
      } finally {
        state.busy = false;
        state.draw();
        output.querySelector('h2[tabindex]')?.focus();
      }
    }
    form.addEventListener('input', (event) => {
      if (event.target.id === 'media-tool-files') state.files = Array.from(event.target.files);
      read();
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      read(0);
      if (subtitles || state.fields.rule !== 'regex') run(false);
    });
    panel.addEventListener('click', (event) => {
      const opener = event.target.closest('[data-tool-browse]');
      if (opener) {
        const input = field(opener.dataset.toolBrowse);
        openMediaDirectoryPicker(api, modal, {
          label: form.querySelector(`label[for="${input.id}"]`).textContent, start: input.value, opener,
          onSelect: (value) => { input.value = value; read(); },
        });
      }
      if (event.target.closest('[data-tool-apply]')) run(true);
      const button = event.target.closest('[data-tool-page]');
      if (button) {
        state.page += Number(button.dataset.toolPage);
        draw();
        output.querySelector(`[data-tool-page="${button.dataset.toolPage}"]:not(:disabled), [data-tool-page]:not(:disabled)`)?.focus();
      }
    });
    draw();
  };
}
