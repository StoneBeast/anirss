import { esc, fmtBytes, fmtDate, fmtSpeed, icon, pageHeader, relTime, untilTime } from './ui.mjs';
import { extraFormHTML, extraSettingsHTML, viewExtras } from './extras-view.mjs';
import { authGateHTML, recoveryCodeModalHTML, recoveryCodeSectionHTML, securityCardHTML } from './auth-view.mjs';
import { createMediaLibrary } from './media-library.mjs';
import { defaultDownloadId, downloadPathLabel, libraryOptions, previewExtraPaths, previewLibraryFields, seriesOptions } from './library-fields.mjs';

(function () {
  /* ============================================================
   * 基础工具
   * ============================================================ */

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mediaLibrary = createMediaLibrary(api, { openModal, closeModal });
  const UPDATE_CHECK_INTERVAL = 12 * 60 * 60 * 1000;
  const UPDATE_CHECK_RETRY = 30 * 60 * 1000;
  const DISMISSED_UPDATE_KEY = 'anirss-dismissed-update-version';

  const API = (() => {
    const p = location.pathname.endsWith('/') ? location.pathname : `${location.pathname}/`;
    return `${p}api/`;
  })();

  const S = {
    data: null,
    qbStatus: null,
    qbLoading: false,
    view: 'overview',
    subFilter: 'all',
    downloadFilter: 'all',
    formDirty: false,
    testResult: null,
    proxyTestResult: null,
    updateResult: null,
    updateCheck: null,
    nextUpdateCheckAt: 0,
    dismissedUpdateVersion: '',
    drawer: null,
    modal: null,
    libraryChecks: new Map(),
    extraSeasons: new Map(),
    extraDraft: null,
    extraOpenRecords: [],
    extraSubmitting: false,
    nameTouched: false,
    nameTimer: null,
    nameToken: 0,
    lastResolveUrl: '',
    subView: (() => {
      try { return (localStorage.getItem('anirss-subview') || localStorage.getItem('qbrss-subview')) === 'grid' ? 'grid' : 'list'; } catch { return 'list'; }
    })(),
    searchResult: null,
    searchLoading: false,
    searchError: '',
    searchPending: false,
    searchStage: '',
    searchSeq: 0,
    confirmResolve: null,
    refreshing: false,
    loadError: '',
    offlineNotified: false,
    pollTimer: null,
    qbPollTimer: null,
    authEpoch: 0,
    auth: {
      checked: false,
      recovering: false,
      corrupt: false,
      initialized: true,
      authenticated: false,
      username: 'admin',
      sessionType: '',
      csrfToken: '',
      bypassEligible: false,
      bypassPaused: false,
      currentClientIp: '',
      security: null,
      error: '',
    },
    etags: new Map(),
    renderedView: null,
    viewDirty: false,
    drafts: {},
    modalDirty: false,
    // 遮罩点击保护：弹窗里的表单只要被改过，就不再响应「点旁边关掉」
    modalEdited: false,
    modalOpenedAt: 0,
    subModalDraft: null,
  };

  function safeUrl(value) {
    const s = String(value == null ? '' : value);
    try {
      const u = new URL(s);
      return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '#';
    } catch {
      return '#';
    }
  }

  function hostOf(value) {
    try { return new URL(value).host; } catch { return String(value || ''); }
  }

  function fmtCount(n) {
    const num = Number(n) || 0;
    return num.toLocaleString('zh-CN');
  }

  function fmtClock(ts) {
    try {
      return new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(Number(ts)));
    } catch {
      return '';
    }
  }

  function ruleCount(text) {
    return String(text || '').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#')).length;
  }

  function sanitizePathName(name) {
    return String(name == null ? '' : name)
      .replace(/[\\/:*?"<>|]+/g, '_')
      .replace(/[\u0000-\u001f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s]+|[.\s]+$/g, '')
      .trim()
      .slice(0, 120);
  }

  function substituteNameInPath(path, name) {
    const safe = sanitizePathName(name);
    return String(path == null ? '' : path)
      .replace(/\$?\{\{\s*name\s*\}\}|\$\{\s*name\s*\}/gi, () => safe || '${name}');
  }

  function composeClientUrl(base, subPath) {
    const b = String(base || '').trim().replace(/\/+$/, '');
    const p = String(subPath || '').trim();
    if (!p) return b;
    if (/^https?:\/\//i.test(p)) return p;
    if (!b) return p;
    return `${b}/${p.replace(/^\/+/, '')}`;
  }

  function isHttp(value) {
    try {
      const u = new URL(value);
      return u.protocol === 'http:' || u.protocol === 'https:';
    } catch { return false; }
  }

  function regexErrorOf(text) {
    const lines = String(text || '').split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const p = lines[i].trim();
      if (!p || p.startsWith('#')) continue;
      try { new RegExp(p, 'i'); } catch (e) {
        return `第 ${i + 1} 行正则无效：${e.message}`;
      }
    }
    return '';
  }

  function isPublicAuthPath(pathname) {
    const clean = String(pathname || '').replace(/^\/+/, '').split('?')[0];
    return clean === 'auth/status' || clean === 'auth/setup' || clean === 'auth/login' || clean === 'auth/bypass' || clean === 'auth/recover';
  }

  /** 带 ETag 协商的 GET：内容没变时服务端返回 304，返回 null 表示无需更新 */
  async function apiCached(pathname, options) {
    const epoch = S.authEpoch;
    const opts = options || {};
    const headers = {};
    const etag = S.etags.get(pathname);
    if (etag) headers['If-None-Match'] = etag;
    if (opts.poll) headers['X-AniRSS-Poll'] = '1';
    let res;
    try {
      res = await fetch(API + String(pathname).replace(/^\/+/, ''), {
        method: 'GET',
        headers,
        cache: 'no-store',
      });
    } catch {
      ensureAuthEpoch(epoch);
      throw new Error('无法连接应用服务，请确认服务仍在运行');
    }
    ensureAuthEpoch(epoch);
    if (res.status === 304) return null;
    const data = await parseJsonResponse(res, pathname, epoch);
    ensureAuthEpoch(epoch);
    if (res.headers.get('ETag')) S.etags.set(pathname, res.headers.get('ETag'));
    return data;
  }

  function ensureAuthEpoch(epoch) {
    if (epoch === S.authEpoch) return;
    const err = new Error('登录状态已变更');
    err.authHandled = true;
    throw err;
  }

  async function parseJsonResponse(res, pathname, epoch) {
    const raw = await res.text();
    ensureAuthEpoch(epoch);
    let data = {};
    if (raw) {
      try { data = JSON.parse(raw); } catch { throw new Error('应用服务返回了无法解析的响应'); }
    }
    if (!res.ok) {
      if ((res.status === 401 || (res.status === 503 && data.code === 'AUTH_CORRUPT')) && !isPublicAuthPath(pathname)) {
        handleSessionLost(data);
        const err = new Error(data.error || '登录状态已失效，请重新登录');
        err.status = res.status;
        err.code = data.code || 'AUTH_REQUIRED';
        err.authHandled = true;
        throw err;
      }
      const err = new Error(data.error || `请求失败（HTTP ${res.status}）`);
      err.status = res.status;
      err.code = data.code || '';
      throw err;
    }
    return data;
  }

  async function api(pathname, options) {
    const epoch = S.authEpoch;
    const opts = options || {};
    const method = (opts.method || 'GET').toUpperCase();
    const headers = {};
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method) && S.auth.csrfToken) {
      headers['X-CSRF-Token'] = S.auth.csrfToken;
    }
    if (opts.poll) headers['X-AniRSS-Poll'] = '1';
    let res;
    try {
      res = await fetch(API + String(pathname).replace(/^\/+/, ''), {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        cache: 'no-store',
      });
    } catch {
      ensureAuthEpoch(epoch);
      throw new Error('无法连接应用服务，请确认服务仍在运行');
    }
    return parseJsonResponse(res, pathname, epoch);
  }

  function toast(message, type, title, link) {
    const root = $('#toast-root');
    if (!root) return;
    const kind = type || 'info';
    const iconName = kind === 'success' ? 'check' : kind === 'error' || kind === 'warn' ? 'alert' : 'info';
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = `
      <div class="toast-icon">${icon(iconName, 12)}</div>
      <div class="toast-text">
        ${title ? `<strong>${esc(title)}</strong>` : ''}<span>${esc(message)}</span>
        ${link ? `<a class="btn btn-sm toast-action" href="${esc(safeUrl(link.href))}" target="_blank" rel="noopener" data-action="toast-close">${icon('external', 14)}${esc(link.label)}</a>` : ''}
      </div>
      <button class="toast-close" type="button" data-action="toast-close" aria-label="关闭通知">${icon('x', 11)}</button>`;
    root.appendChild(el);
    if (!link) setTimeout(() => dismissToast(el), 4600);
    return el;
  }

  function dismissToast(el) {
    if (!el?.isConnected || el.classList.contains('out')) return;
    if (el.dataset.updateVersion) rememberUpdateVersion(el.dataset.updateVersion);
    if (reducedMotion.matches) {
      el.remove();
      return;
    }
    el.classList.add('out');
    const duration = Number.parseFloat(getComputedStyle(el).getPropertyValue('--motion-exit'));
    setTimeout(() => el.remove(), duration + 30);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  function applyTheme(theme, persist) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);
    if (persist) {
      try { localStorage.setItem('anirss-theme', next); } catch { /* ignore */ }
    }
    window.anirssAppearance.syncThemeColor();
    const btn = $('#theme-toggle');
    if (btn) {
      btn.innerHTML = icon(next === 'light' ? 'moon' : 'sun', 17);
      btn.title = next === 'light' ? '切换到深色主题' : '切换到浅色主题';
      btn.setAttribute('aria-label', btn.title);
    }
    if (!S.auth.authenticated && S.auth.checked) renderAuthGate();
  }

  function paintStaticIcons(root) {
    const manga = document.documentElement.dataset.appearance === 'manga';
    $$('[data-icon]', root).forEach((el) => {
      const name = (manga && el.dataset.mangaIcon) || el.dataset.icon;
      el.innerHTML = icon(name, 18);
    });
  }

  async function withBusy(btn, fn) {
    if (!btn) return fn();
    if (btn.dataset.busy === '1') return undefined;
    btn.dataset.busy = '1';
    btn.classList.add('is-busy');
    btn.disabled = true;
    try {
      return await fn();
    } catch (e) {
      if (!e.authHandled) toast(e.message, 'error');
      return undefined;
    } finally {
      btn.classList.remove('is-busy');
      btn.disabled = false;
      delete btn.dataset.busy;
    }
  }

  /* ============================================================
   * 路由 / 渲染骨架
   * ============================================================ */

  const ROUTES = {
    overview: '总览',
    subs: '追番',
    extras: '补番',
    'media-library': '管理媒体库',
    downloads: '下载记录',
    library: '站点与媒体库',
    connection: '设置',
  };

  function readRoute() {
    const raw = (location.hash || '').replace(/^#\/?/, '');
    return Object.prototype.hasOwnProperty.call(ROUTES, raw) ? raw : 'overview';
  }

  // 站内切页只改当前这条历史记录，不给 location.hash 赋值：
  // 应用本身只有一层页面，切「追番 / 补番」不该在浏览器历史里堆栈。
  // 否则手机上按返回会先退到上一个标签页，要连按几次才退出页面。
  function goRoute(hash) {
    const raw = String(hash == null ? '' : hash);
    const target = raw.startsWith('#') ? raw : `#/${raw || 'overview'}`;
    if (location.hash === target) return;
    // 弹层还开着：先收掉占位记录，落回路由记录后再切页
    if (layerGuards > 0) {
      pendingRoute = target;
      collapseLayerGuards(layerGuards);
      return;
    }
    history.replaceState(history.state, '', target);
    onRoute();
  }

  function onHashChange() {
    if (suppressRoute) return;
    // 浏览器把新 hash 压成了一条新记录（直接改地址 / 外部跳转），占位记录在它下面：
    // 连同这条新记录一起退掉，再落回目标路由
    if (layerGuards > 0) {
      pendingRoute = location.hash || '#/overview';
      if (!collapseLayerGuards(layerGuards + 1)) onRoute();
      return;
    }
    onRoute();
  }

  function onRouteLinkClick(e) {
    if (e.defaultPrevented || (e.button != null && e.button !== 0)) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const hit = e.target && e.target.nodeType === 1 ? e.target.closest('a[href^="#/"]') : null;
    if (!hit || (hit.target && hit.target !== '_self')) return;
    const raw = (hit.getAttribute('href') || '').replace(/^#\/?/, '');
    if (!Object.prototype.hasOwnProperty.call(ROUTES, raw)) return;
    e.preventDefault();
    goRoute(`#/${raw}`);
  }

  function onRoute() {
    const next = readRoute();
    if (next !== S.view) {
      if (S.view === 'extras') S.extraOpenRecords = openExtraRecords($('#view'));
      // 离开当前页前保存未提交的草稿（页面内表单 + 追番弹窗）
      if (S.viewDirty) {
        const el = $('#view');
        if (el) S.drafts[S.view] = captureViewDraft(el);
      }
      const modalDraft = captureSubModalDraft();
      S.view = next;
      S.formDirty = false;
      S.viewDirty = false;
      S.testResult = null;
      closeLayers();
      if (modalDraft) S.subModalDraft = modalDraft;
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (!S.auth.authenticated) {
      lastHash = location.hash;
      return;
    }
    renderChrome();
    renderView();
    showUpdateReminder();
    if (next === 'overview') loadQbStatus();
    if (next === 'extras') refreshExtrasStatus(null, true);
    if (next === 'connection') loadAuthSecurity();
    if (next === 'subs' && S.subModalDraft) {
      const draft = S.subModalDraft;
      S.subModalDraft = null;
      openSubModal(draft.id || undefined, { draft });
    }
    lastHash = location.hash;
  }

  function renderChrome() {
    $$('#nav a').forEach((a) => {
      const active = a.dataset.nav === S.view;
      a.classList.toggle('active', active);
      if (active) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    const crumb = $('#crumb');
    if (crumb) crumb.textContent = ROUTES[S.view] || '总览';

    const count = S.data ? S.data.stats.subs : 0;
    const navCount = $('#nav-sub-count');
    if (navCount) navCount.textContent = count ? String(count) : '';
    const extraCount = S.data ? (S.data.extras || []).length : 0;
    const navExtra = $('#nav-extra-count');
    if (navExtra) navExtra.textContent = extraCount ? String(extraCount) : '';

    updateConnectionChrome();
    const checkAll = $('#check-all-btn');
    if (checkAll) {
      const visible = S.view === 'overview' || S.view === 'subs';
      checkAll.style.display = visible ? '' : 'none';
      checkAll.disabled = !S.data || S.data.stats.enabled === 0;
      const label = checkAll.querySelector('span:last-child');
      if (label) label.textContent = S.data && S.data.stats.checking > 0 ? '检查中…' : '全部检查';
    }
  }

  function updateConnectionChrome() {
    const qb = S.data ? S.data.qb : null;
    const st = S.qbStatus;
    let dotClass = 'dot';
    let text = '读取中';
    let side = '正在读取连接状态…';
    let tip = '';

    if (S.offlineNotified) {
      dotClass = 'dot red';
      text = '服务离线';
      side = '无法连接应用服务';
    } else if (st && st.ok) {
      dotClass = 'dot green';
      text = st.version ? `qB ${st.version}` : 'qB 已连接';
      side = `${st.version || '已连接'} · ↓ ${fmtSpeed(st.dlSpeed || 0)}`;
      tip = `qBittorrent WebUI ${st.webapi || ''} · ${st.connectionStatus || ''}`;
    } else if (st && st.ok === false && st.error) {
      dotClass = 'dot red';
      text = 'qB 异常';
      side = 'qBittorrent 连接异常';
      tip = st.error;
    } else if (qb && qb.lastTest && qb.lastTest.ok) {
      dotClass = 'dot green';
      text = 'qB 已连接';
      side = qb.lastTest.version || '已连接';
    } else if (qb && qb.lastTest && qb.lastTest.ok === false) {
      dotClass = 'dot red';
      text = '连接失败';
      side = 'qBittorrent 连接失败';
      tip = qb.lastTest.error || '';
    } else if (qb && qb.baseUrl) {
      dotClass = 'dot amber';
      text = '未验证';
      side = hostOf(qb.baseUrl);
    } else {
      dotClass = 'dot amber';
      text = '未配置';
      side = '尚未配置 qBittorrent';
    }

    const statusDot = $('#status-dot');
    const statusText = $('#status-text');
    const sideDot = $('#side-dot');
    const sideText = $('#side-conn-text');
    if (statusDot) statusDot.className = dotClass;
    if (statusText) statusText.textContent = text;
    if (sideDot) sideDot.className = dotClass;
    if (sideText) sideText.textContent = side;
    const pill = $('#status-pill');
    if (pill) pill.title = tip || '';
  }

  /* ------------------------------------------------------------
   * 视图重绘时的表单草稿
   * renderView() 会整体替换 #view 的 HTML；后台轮询（12 秒一次）、
   * 「刷新状态」、窗口重新可见都会走到这里，不暂存就会把用户刚粘贴的
   * 磁力链接、名称、分类等清空（v1.7.1 修复）。这里按 id 暂存后还原，
   * 顺带还原焦点与光标位置，正在输入法组字时则由 refresh 跳过重绘。
   * ---------------------------------------------------------- */

  const DRAFT_TEXT_TYPES = new Set(['text', 'search', 'url', 'tel', 'email', 'password', 'number', 'date', 'time', 'datetime-local']);

  function draftKind(el) {
    const tag = el.tagName;
    if (tag === 'TEXTAREA') return 'text';
    if (tag === 'SELECT') return 'select';
    if (tag !== 'INPUT') return '';
    const type = String(el.type || 'text').toLowerCase();
    if (type === 'file') return 'file';
    if (type === 'checkbox' || type === 'radio') return 'check';
    return DRAFT_TEXT_TYPES.has(type) ? 'text' : '';
  }

  function captureViewDraft(root) {
    const active = document.activeElement;
    const fields = [];
    let focused = null;
    $$('[id]', root).forEach((el) => {
      const kind = draftKind(el);
      if (!kind) return;
      const item = { id: el.id, kind, value: '', checked: false, files: null };
      if (kind === 'file') {
        item.files = Array.from(el.files || []);
      } else if (kind === 'check') {
        item.checked = !!el.checked;
      } else {
        item.value = el.value;
      }
      fields.push(item);
      if (el === active) {
        let start = null;
        let end = null;
        try {
          start = el.selectionStart;
          end = el.selectionEnd;
        } catch { /* select / number 等没有选区 */ }
        focused = { id: el.id, start, end };
      }
    });
    const disclosures = $$('details[id][open]', root).map((el) => el.id);
    return { fields, focused, disclosures };
  }

  function restoreViewDraft(root, draft) {
    const byId = new Map($$('[id]', root).map((el) => [el.id, el]));
    for (const id of draft.disclosures || []) {
      const el = byId.get(id);
      if (el) el.open = true;
    }
    draft.fields.forEach((item) => {
      const el = byId.get(item.id);
      if (!el) return;
      if (item.kind === 'file') {
        if (!item.files) return;
        try {
          const dt = new DataTransfer();
          item.files.forEach((file) => dt.items.add(file));
          el.files = dt.files;
        } catch { /* 浏览器不允许写 FileList 时只能让用户重选 */ }
        return;
      }
      if (item.kind === 'check') {
        el.checked = item.checked;
        return;
      }
      if (item.kind === 'select') {
        if ($$('option', el).some((opt) => opt.value === item.value)) el.value = item.value;
        return;
      }
      el.value = item.value;
    });
    if (draft.focused) {
      const el = byId.get(draft.focused.id);
      if (el && !el.disabled) {
        try {
          el.focus({ preventScroll: true });
          if (draft.focused.start != null && typeof el.setSelectionRange === 'function') {
            el.setSelectionRange(draft.focused.start, draft.focused.end);
          }
        } catch { /* 焦点还原失败不影响重绘结果 */ }
      }
    }
  }

  /** 追番弹窗草稿：切换页面时暂存，切回来再原样恢复 */
  function captureSubModalDraft() {
    const form = $('#sub-form');
    if (!form || !S.modalDirty) return null;
    const read = (id) => {
      const el = $(`#${id}`, form);
      if (!el) return '';
      return draftKind(el) === 'check' ? !!el.checked : el.value;
    };
    return {
      id: form.dataset.id || '',
      mode: form.dataset.mode || 'base',
      values: {
        name: read('f-name'),
        baseId: read('f-base'),
        path: read('f-path'),
        url: read('f-url'),
        include: read('f-include'),
        exclude: read('f-exclude'),
        ignoreCase: !!read('f-ignorecase'),
        savePath: read('f-savepath'),
        libraryId: read('f-path-preset'),
        librarySeason: read('sub-library-season'),
        seriesName: read('sub-series'),
        category: read('f-category'),
        tags: read('f-tags'),
        intervalMin: read('f-interval'),
        maxPerCheck: read('f-max'),
        enabled: !!read('f-enabled'),
      },
      nameTouched: !!S.nameTouched,
    };
  }

  function viewHTML(view) {
    const fn = {
      overview: viewOverview,
      subs: viewSubs,
      extras: () => viewExtras(S.data),
      downloads: viewDownloads,
      library: viewLibrary,
      connection: viewConnection,
    }[view];
    return fn ? fn() : viewOverview();
  }

  const FORM_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION']);

  /** 把新 HTML 的属性/文本同步到现有 DOM，保留元素、焦点与输入内容 */
  function patchNode(node, src) {
    if (!node || !src) return;
    if (node.nodeType !== src.nodeType) {
      node.replaceWith(src.cloneNode(true));
      return;
    }
    if (node.nodeType === 3) {
      if (node.nodeValue !== src.nodeValue) node.nodeValue = src.nodeValue;
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.tagName !== src.tagName) {
      node.replaceWith(src.cloneNode(true));
      return;
    }
    const active = document.activeElement;
    if (active && node.contains(active)) return; // 正在编辑/聚焦的子树保持原样
    if (FORM_TAGS.has(node.tagName)) return; // 表单控件不碰，避免清掉未提交内容
    for (const attr of Array.from(src.attributes)) {
      if (node.getAttribute(attr.name) !== attr.value) node.setAttribute(attr.name, attr.value);
    }
    for (const attr of Array.from(node.attributes)) {
      if (node.tagName === 'DETAILS' && attr.name === 'open') continue;
      if (!src.hasAttribute(attr.name)) node.removeAttribute(attr.name);
    }
    patchChildren(node, src);
  }

  function patchChildren(parent, srcParent) {
    const kids = Array.from(parent.childNodes);
    const srcs = Array.from(srcParent.childNodes);
    const kidEls = kids.filter((k) => k.nodeType === 1);
    const srcEls = srcs.filter((s) => s.nodeType === 1);
    const allKeyed = srcEls.length > 0 && srcEls.every((s) => s.hasAttribute('data-key'));
    const anyKeyed = kidEls.some((k) => k.hasAttribute('data-key'));
    // 带 data-key 的列表（下载行 / 追番卡片 / 抽屉条目…）：数量或顺序变化时按 key
    // 复用现有节点，避免整列表重建造成的闪动、封面重载与滚动跳动
    if (allKeyed && anyKeyed) {
      const same = kidEls.length === srcEls.length &&
        kidEls.every((k, i) => k.getAttribute('data-key') === srcEls[i].getAttribute('data-key'));
      if (!same) {
        const active = document.activeElement;
        if (active && parent.contains(active)) return; // 正在编辑的列表等编辑结束再对齐
        const byKey = new Map(kidEls.map((k) => [k.getAttribute('data-key'), k]));
        const frag = document.createDocumentFragment();
        for (const s of srcEls) {
          const ex = byKey.get(s.getAttribute('data-key'));
          if (ex) {
            byKey.delete(s.getAttribute('data-key'));
            patchNode(ex, s);
            frag.appendChild(ex);
          } else {
            frag.appendChild(s.cloneNode(true));
          }
        }
        parent.replaceChildren(frag); // 剩下的（含多余空白文本节点）一并清掉
        return;
      }
      // 结构一致：落到下面的逐节点比对，不移动任何节点
    }
    if (kids.length === srcs.length) {
      for (let i = 0; i < kids.length; i += 1) patchNode(kids[i], srcs[i]);
      return;
    }
    const active = document.activeElement;
    if (active && parent.contains(active)) return;
    const frag = document.createDocumentFragment();
    srcs.forEach((s) => frag.appendChild(s.cloneNode(true)));
    parent.replaceChildren(frag);
  }

  /** 原地更新（后台轮询用）：不重绘整页、不闪、不丢焦点与滚动位置 */
  function patchView(html) {
    const view = $('#view');
    if (!view) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    patchChildren(view, tpl.content);
  }

  function softRenderView() {
    if (!S.data) return;
    if (S.view === 'media-library') {
      renderView();
      return;
    }
    const view = $('#view');
    if (!view) return;
    if (S.view === 'connection' && S.formDirty) {
      renderConnectionResult();
      return;
    }
    patchView(viewHTML(S.view));
    if (S.view === 'extras') updateHardlinkPreview();
  }

  function openExtraRecords(view) {
    return $$('details.extra-card-details[open]', view).map((section) => section.id);
  }

  function renderView() {
    if (!S.data) {
      if (S.loadError) renderFatal();
      return;
    }
    if (S.view === 'connection' && S.formDirty) return;
    const el = $('#view');
    if (!el) return;
    if (S.view === 'media-library') {
      if (S.renderedView !== S.view || !el.querySelector('#media-library')) {
        el.dataset.view = S.view;
        mediaLibrary.mount(el, () => S.data.paths);
        S.renderedView = S.view;
      }
      return;
    }
    // 同页重绘时暂存；跨页返回时用离开前保存的草稿
    const changedPage = S.renderedView !== S.view;
    const draft = changedPage ? S.drafts[S.view] : (S.viewDirty ? captureViewDraft(el) : null);
    const openSections = S.view === 'extras' ? (changedPage ? S.extraOpenRecords : openExtraRecords(el)) : [];
    el.dataset.view = S.view;
    el.innerHTML = viewHTML(S.view);
    if (changedPage && el.animate && !reducedMotion.matches) {
      const style = getComputedStyle(el);
      const duration = Number.parseFloat(style.getPropertyValue('--motion-ui'));
      const easing = style.getPropertyValue('--ease-out').trim();
      Array.from(el.children).slice(0, 5).forEach((section, i) => {
        section.animate([{ opacity: 0.5, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], {
          duration, easing, delay: Math.min(i * 24, 72), fill: 'backwards',
        });
      });
    }
    if (draft) {
      restoreViewDraft(el, draft);
      S.viewDirty = true;
      if (S.view === 'connection') S.formDirty = true;
    }
    for (const id of openSections) {
      const section = document.getElementById(id);
      if (section) section.open = true;
    }
    S.renderedView = S.view;
  }

  function renderFatal() {
    const el = $('#view');
    if (!el) return;
    delete el.dataset.view;
    el.innerHTML = `
      <div class="empty" style="margin-top:60px">
        <div class="empty-icon">${icon('alert', 30)}</div>
        <h3>应用服务不可用</h3>
        <p>${esc(S.loadError || '无法加载数据')}<br>请确认 anirss 服务进程仍在运行，然后重试。</p>
        <div class="empty-actions"><button class="btn btn-primary" data-action="refresh">${icon('refresh')}重新加载</button></div>
      </div>`;
  }

  /* ============================================================
   * 总览
   * ============================================================ */

  function viewOverview() {
    const d = S.data;
    const st = d.stats;
    const verified = !!((d.qb.lastTest && d.qb.lastTest.ok) || d.qb.verifiedAt);
    const summary = st.subs
      ? st.enabled ? `${fmtCount(st.enabled)} 个追番已启用自动检查` : '当前没有启用的追番。'
      : '添加第一个追番，开始自动检查 RSS。';
    const recent = (d.downloads || []).slice(0, 6);
    const upcoming = d.subs
      .filter((s) => s.enabled)
      .sort((a, b) => (a.nextCheckAt || 0) - (b.nextCheckAt || 0))
      .slice(0, 5);

    return `
      ${pageHeader({
    title: '总览', iconName: 'nav-overview', description: summary,
    actions: `<button class="btn btn-primary" type="button" data-action="open-sub">${icon('plus')}新增追番</button>
      <a class="btn" href="#/library">${icon('folder')}站点与媒体库</a>`,
  })}

      ${renderSetup(verified)}

      <section class="stats">
        ${statCard('rss', 'hue-blue', st.subs, '追番总数', `${st.enabled} 个启用`)}
        ${statCard('download', 'hue-green', st.downloadsToday, '今日提交', `累计 ${st.downloadsTotal}`)}
        ${statCard('clock', 'hue-amber', st.due, '待检查', '每 15 秒扫描一次')}
        ${statCard('alert', 'hue-red', st.failed, '失败记录', st.pending ? `${st.pending} 条提交中` : '可在下载记录重试')}
      </section>

      <div class="layout-2">
        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">最近下载</div>
            </div>
            <a class="card-link" href="#/downloads">全部记录 ${icon('chevron-right')}</a>
          </div>
          <div class="card-body" style="padding-top:10px">
            ${recent.length ? `
              <div class="table-wrap">
                <table class="table recent-table">
                  <thead><tr><th>条目</th><th>时间</th><th>状态</th></tr></thead>
                  <tbody>${recent.map((x) => `
                    <tr>
                      <td><div class="t-title" title="${esc(x.title)}">${x.episodeLabel ? `<span class="chip accent t-ep">${esc(x.episodeLabel)}</span> ` : ''}${esc(x.title)}</div><div class="t-sub">${esc(x.savePath || 'qBittorrent 默认路径')}</div></td>
                      <td class="t-time">${relTime(x.createdAt)}</td>
                      <td>${downloadBadge(x.status)}</td>
                    </tr>`).join('')}
                  </tbody>
                </table>
              </div>` : `
              <div class="qb-empty">还没有下载记录。添加追番后，匹配到的新条目会自动出现在这里。</div>`}
          </div>
        </div>

        <div class="stack">
          ${qbCardHTML()}
          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">接下来</div>
              </div>
            </div>
            <div class="card-body" style="padding-top:10px">
              ${upcoming.length ? `<div class="next-list">${upcoming.map((s) => `
                <div class="next-item">
                  <span class="next-dot"></span>
                  <span class="next-name" title="${esc(s.name)}">${esc(s.name)}</span>
                  <span class="next-time">${untilTime(s.nextCheckAt)}</span>
                </div>`).join('')}</div>` : '<div class="qb-empty">暂无启用的追番</div>'}
            </div>
          </div>
        </div>
      </div>`;
  }

  function renderSetup(verified) {
    const d = S.data;
    const steps = [
      { done: verified, title: '连接 qBittorrent', desc: '填写 WebUI 地址和账号，确保能添加种子', action: 'open-connection', label: '去连接' },
      { done: d.stats.subs > 0, title: '新增追番', desc: '选内置站点 + 路径，配合包含/排除正则', action: 'open-sub', label: '新增追番' },
    ];
    if (steps.every((s) => s.done)) return '';
    return `
      <div class="card" style="margin-bottom:16px;border-color:rgba(56,182,255,.16)">
        <div class="card-head">
          <div>
            <div class="card-title">三步开始</div>
          </div>
          <span class="chip accent">${icon('zap')}自动化</span>
        </div>
        <div class="card-body" style="padding-top:6px">
          <div class="setup">
            ${steps.map((s, i) => `
              <div class="setup-item ${s.done ? 'done' : ''}">
                <span class="setup-num">${s.done ? icon('check', 13) : i + 1}</span>
                <div class="setup-main"><strong>${s.title}</strong><small>${s.desc}</small></div>
                ${s.done
    ? '<span class="setup-state">已完成</span>'
    : `<button class="btn btn-sm" data-action="${s.action}">${s.label}${icon('chevron-right')}</button>`}
              </div>`).join('')}
          </div>
        </div>
      </div>`;
  }

  function statCard(iconName, hue, value, label, foot) {
    return `
      <div class="stat ${hue}">
        <div class="stat-top">
          <span class="stat-icon">${icon(iconName, 15)}</span>
          <span class="stat-foot">${esc(foot)}</span>
        </div>
        <div class="stat-value">${fmtCount(value)}</div>
        <div class="stat-label">${esc(label)}</div>
      </div>`;
  }

  function qbCardHTML() {
    const qb = S.data.qb;
    if (!qb.baseUrl) {
      return `
        <div class="card">
          <div class="card-body">
            <div class="qb-head">
              <span class="qb-logo">${icon('server')}</span>
              <div><div class="qb-name">qBittorrent</div><div class="qb-ver">尚未配置</div></div>
            </div>
            <div class="qb-empty">配置 WebUI 地址后即可自动提交种子。</div>
            <div style="text-align:center;margin-top:12px"><a class="btn btn-sm" href="#/connection">${icon('plug')}配置 qBittorrent</a></div>
          </div>
        </div>`;
    }
    if (!qb.verifiedAt && !qb.lastTest) {
      return `
        <div class="card">
          <div class="card-body">
            <div class="qb-head">
              <span class="qb-logo" style="background:var(--amber-soft);color:var(--amber)">${icon('server')}</span>
              <div style="min-width:0;flex:1"><div class="qb-name">qBittorrent</div><div class="qb-ver">${esc(hostOf(qb.baseUrl))} · 尚未验证</div></div>
            </div>
            <div class="qb-empty">完成连接测试后，这里会显示 qBittorrent 版本、速度和活动任务。</div>
            <div style="text-align:center;margin-top:12px"><a class="btn btn-sm" href="#/connection">${icon('plug')}去连接</a></div>
          </div>
        </div>`;
    }
    const st = S.qbStatus;
    if (!st) {
      return `
        <div class="card">
          <div class="card-body">
            <div class="qb-head">
              <span class="qb-logo">${icon('server')}</span>
              <div><div class="qb-name">qBittorrent</div><div class="qb-ver">正在读取状态…</div></div>
            </div>
            <div class="qb-empty"><span class="spinner" style="display:inline-block;vertical-align:-2px"></span> 连接中</div>
          </div>
        </div>`;
    }
    if (!st.ok) {
      return `
        <div class="card">
          <div class="card-body">
            <div class="qb-head">
              <span class="qb-logo" style="background:var(--red-soft);color:var(--red)">${icon('server')}</span>
              <div><div class="qb-name">qBittorrent</div><div class="qb-ver">连接异常</div></div>
              <a class="card-link" style="margin-left:auto" href="#/connection">设置</a>
            </div>
            <div class="qb-error">${esc(st.error || '无法连接 qBittorrent')}</div>
            <div style="text-align:center;margin-top:12px"><a class="btn btn-sm" href="#/connection">${icon('plug')}检查连接</a></div>
          </div>
        </div>`;
    }
    const active = st.active || [];
    return `
      <div class="card">
        <div class="card-body">
          <div class="qb-head">
            <span class="qb-logo">${icon('server')}</span>
            <div style="min-width:0;flex:1">
              <div class="qb-name">qBittorrent</div>
              <div class="qb-ver">${esc(st.version || '')} · WebAPI ${esc(st.webapi || '—')}</div>
            </div>
            <a class="icon-btn" href="${esc(safeUrl(qb.baseUrl))}" target="_blank" rel="noopener" title="打开 qBittorrent WebUI">${icon('external')}</a>
          </div>
          <div class="speed-row">
            <div class="speed down"><small>DOWNLOAD</small><strong>${fmtSpeed(st.dlSpeed || 0)}</strong></div>
            <div class="speed up"><small>UPLOAD</small><strong>${fmtSpeed(st.upSpeed || 0)}</strong></div>
          </div>
          ${active.length ? active.slice(0, 3).map((t) => `
            <div class="torrent">
              <div class="torrent-top">
                <span class="torrent-name" title="${esc(t.name)}">${esc(t.name)}</span>
                <span class="torrent-meta">${Math.round((t.progress || 0) * 100)}% · ${fmtSpeed(t.dlspeed || 0)}</span>
              </div>
              <div class="bar"><div class="bar-inner" style="width:${Math.min(100, Math.max(0, (t.progress || 0) * 100))}%"></div></div>
            </div>`).join('') : '<div class="qb-empty">当前没有正在下载的任务</div>'}
        </div>
      </div>`;
  }

  function downloadBadge(status) {
    const map = {
      ok: ['green', '已提交'],
      failed: ['red', '失败'],
      pending: ['blue', '提交中'],
      duplicate: ['gray', '重复跳过'],
    };
    const item = map[status] || ['gray', status || '未知'];
    return `<span class="badge ${item[0]}">${item[1]}</span>`;
  }

  /* ============================================================
   * 追番列表
   * ============================================================ */

  function viewSubs() {
    const d = S.data;
    const filters = [
      { key: 'all', label: '全部', count: d.subs.length },
      { key: 'enabled', label: '已启用', count: d.subs.filter((s) => s.enabled).length },
      { key: 'paused', label: '已暂停', count: d.subs.filter((s) => !s.enabled).length },
      { key: 'error', label: '异常', count: d.subs.filter((s) => s.lastCheck && !s.lastCheck.ok).length },
    ];
    let list = d.subs;
    if (S.subFilter === 'enabled') list = list.filter((s) => s.enabled);
    else if (S.subFilter === 'paused') list = list.filter((s) => !s.enabled);
    else if (S.subFilter === 'error') list = list.filter((s) => s.lastCheck && !s.lastCheck.ok);

    return `
      ${pageHeader({
    title: '追番', iconName: 'nav-subs', description: `共 ${fmtCount(d.subs.length)} 个追番 · ${fmtCount(d.stats.due)} 个等待检查`,
    actions: `<button class="btn btn-primary" type="button" data-action="open-sub">${icon('plus')}新增追番</button>
      <button class="btn" type="button" data-action="open-search">${icon('search')}搜索番剧</button>`,
  })}

      <div class="toolbar">
        <div class="filters">
          ${filters.map((f) => `<button class="filter ${S.subFilter === f.key ? 'active' : ''}" data-action="filter-sub" data-filter="${f.key}">${f.label}${f.count ? ` <span class="faint">${f.count}</span>` : ''}</button>`).join('')}
        </div>
        <div class="toolbar-right">
          <div class="view-switch">
            <button class="view-btn ${S.subView === 'grid' ? '' : 'active'}" type="button" data-action="sub-view" data-view="list" title="列表视图">${icon('list', 15)}</button>
            <button class="view-btn ${S.subView === 'grid' ? 'active' : ''}" type="button" data-action="sub-view" data-view="grid" title="封面视图">${icon('grid', 15)}</button>
          </div>
        </div>
      </div>

      ${d.subs.length === 0 ? `
        <div class="empty">
          <div class="empty-icon">${icon('rss', 30)}</div>
          <h3>还没有追番</h3>
          <p>选一个内置站点、填写追番路径和正则，就可以开始自动追番。</p>
          <div class="empty-actions">
            <button class="btn btn-primary" data-action="open-sub">${icon('plus')}新增追番</button>
            <button class="btn" data-action="open-search">${icon('search')}搜索番剧</button>
            <button class="btn" data-action="open-example">${icon('zap')}填入 Mikan 示例</button>
            <a class="btn btn-ghost" href="#/library">${icon('server')}查看内置站点</a>
          </div>
        </div>` : list.length === 0 ? `
        <div class="empty">
          <div class="empty-icon">${icon('search', 28)}</div>
          <h3>没有符合筛选的追番</h3>
          <p>换一个筛选条件，或者新增追番。</p>
          <div class="empty-actions"><button class="btn" data-action="filter-sub" data-filter="all">查看全部</button></div>
        </div>` : `
        ${S.subView === 'grid'
    ? `<div class="sub-grid">${list.map(subTileHTML).join('')}</div>`
    : `<div class="sub-list">${list.map(subCardHTML).join('')}</div>`}`}`;
  }

  function subTileHTML(s) {
    const meta = s.meta || {};
    const hasError = !!(s.lastCheck && s.lastCheck.ok === false);
    const checking = s.checking || s.queued;
    const id = esc(s.id);
    const cover = meta.hasCover
      ? `<img class="tile-cover" src="${API}cover/${encodeURIComponent(s.id)}" alt="" loading="lazy" onerror="this.remove()">`
      : `<div class="tile-cover tile-cover-empty">${icon('rss', 30)}<span>${esc((meta.title || s.name).slice(0, 10))}</span></div>`;
    const chips = [
      meta.airWeekday ? `<span class="chip">${icon('clock')}${esc(meta.airWeekday)}</span>` : '',
      meta.episodes ? `<span class="chip">全 ${esc(meta.episodes)} 话</span>` : '',
      s.totalDownloads ? `<span class="chip">${icon('download')}${fmtCount(s.totalDownloads)}</span>` : '',
    ].filter(Boolean).join('');
    const links = [
      meta.homeUrl ? `<a href="${esc(safeUrl(meta.homeUrl))}" target="_blank" rel="noopener">${icon('external', 11)}主页</a>` : '',
      meta.bgmUrl ? `<a href="${esc(safeUrl(meta.bgmUrl))}" target="_blank" rel="noopener">${icon('external', 11)}Bangumi</a>` : '',
    ].filter(Boolean).join('');
    return `
      <article class="sub-tile ${s.enabled ? '' : 'disabled'} ${hasError ? 'has-error' : ''}" data-key="${id}" data-action="preview-sub" data-id="${id}" title="${esc(s.name)}">
        <div class="tile-cover-wrap">
          ${cover}
          <div class="tile-badges">
            ${s.enabled ? '' : '<span class="badge gray">已暂停</span>'}
            ${checking ? '<span class="badge blue">检查中</span>' : ''}
            ${hasError ? '<span class="badge red">异常</span>' : ''}
            ${s.needsSeed ? '<span class="chip amber">待初始化</span>' : ''}
          </div>
          <div class="tile-actions">
            <button class="icon-btn tile-toggle ${s.enabled ? '' : 'off'}" type="button" data-action="toggle-sub" data-id="${id}" title="${s.enabled ? '暂停自动检查' : '启用自动检查'}" aria-label="${s.enabled ? '暂停' : '启用'}">${icon('power', 15)}</button>
            <button class="icon-btn" type="button" data-action="check-sub" data-id="${id}" title="立即检查并下载" ${checking ? 'disabled' : ''}>${icon('refresh', 15)}</button>
            <button class="icon-btn" type="button" data-action="edit-sub" data-id="${id}" title="编辑">${icon('edit', 15)}</button>
            <button class="icon-btn danger" type="button" data-action="delete-sub" data-id="${id}" title="删除追番">${icon('trash', 15)}</button>
          </div>
        </div>
        <div class="tile-body">
          <div class="tile-name">${esc(meta.title || s.name)}</div>
          ${chips ? `<div class="tile-meta">${chips}</div>` : ''}
          <div class="tile-foot">
            ${links}
            <span class="tile-time">${s.lastCheck ? relTime(s.lastCheck.at) : '尚未检查'}</span>
          </div>
        </div>
      </article>`;
  }

  function subCardHTML(s) {
    const includeCount = ruleCount(s.include);
    const excludeCount = ruleCount(s.exclude);
    const hasError = !!(s.lastCheck && s.lastCheck.ok === false);
    const checking = s.checking || s.queued;
    const lastOk = s.lastCheck && s.lastCheck.ok;
    const meta = s.meta || {};
    const cover = meta.hasCover
      ? `<img class="sub-cover" src="${API}cover/${encodeURIComponent(s.id)}" alt="" loading="lazy" onerror="this.remove()">`
      : icon('rss');
    const links = (meta.homeUrl || meta.bgmUrl) ? `<div class="sub-links">
        ${meta.homeUrl ? `<a href="${esc(safeUrl(meta.homeUrl))}" target="_blank" rel="noopener">${icon('external', 12)}主页</a>` : ''}
        ${meta.bgmUrl ? `<a href="${esc(safeUrl(meta.bgmUrl))}" target="_blank" rel="noopener">${icon('external', 12)}Bangumi</a>` : ''}
      </div>` : '';
    return `
      <article class="sub-card ${s.enabled ? '' : 'disabled'} ${hasError ? 'has-error' : ''}" data-key="${esc(s.id)}">
        <div class="sub-head">
          <div class="sub-status ${meta.hasCover ? 'has-cover' : ''}">${cover}</div>
          <div class="sub-main">
            <div class="sub-title-row">
              <span class="sub-name">${esc(s.name)}</span>
              ${s.enabled ? '' : '<span class="badge gray">已暂停</span>'}
              ${checking ? '<span class="badge blue">检查中</span>' : ''}
              ${s.needsSeed ? '<span class="chip amber">待初始化</span>' : ''}
              ${meta.airWeekday ? `<span class="chip">${icon('clock')}${esc(meta.airWeekday)}</span>` : ''}
            </div>
            <div class="sub-url" title="${esc(s.url)}">${icon('link')}<span>${esc(s.url)}</span></div>
            ${links}
            <div class="sub-meta">
              ${includeCount ? `<span class="chip accent">${icon('filter')}包含 ${includeCount}</span>` : '<span class="chip muted">全部条目</span>'}
              ${excludeCount ? `<span class="chip red">排除 ${excludeCount}</span>` : ''}
              <span class="chip">${icon('folder')}${esc(s.savePath || selectedLibrary(s.libraryId)?.name || 'qB 默认路径')}</span>
              <span class="chip">${icon('clock')}每 ${s.intervalMin} 分钟</span>
              ${s.category ? `<span class="chip purple">${esc(s.category)}</span>` : ''}
              ${s.tags ? `<span class="chip">${icon('tag')}${esc(s.tags)}</span>` : ''}
            </div>
          </div>
          <div class="sub-actions">
            <button class="switch ${s.enabled ? 'on' : ''}" type="button" data-action="toggle-sub" data-id="${esc(s.id)}" title="${s.enabled ? '暂停自动检查' : '启用自动检查'}" aria-label="${s.enabled ? '暂停' : '启用'}"></button>
            <button class="icon-btn" type="button" data-action="preview-sub" data-id="${esc(s.id)}" title="预览条目">${icon('eye')}</button>
            <button class="icon-btn" type="button" data-action="check-sub" data-id="${esc(s.id)}" title="立即检查并下载" ${checking ? 'disabled' : ''}>${icon('refresh')}</button>
            ${(meta.homeUrl || /bangumiId=\d+/i.test(s.url)) ? `<button class="icon-btn" type="button" data-action="refresh-meta" data-id="${esc(s.id)}" title="刷新封面/番组信息">${icon('image')}</button>` : ''}
            <button class="icon-btn" type="button" data-action="edit-sub" data-id="${esc(s.id)}" title="编辑">${icon('edit')}</button>
            <button class="icon-btn danger" type="button" data-action="delete-sub" data-id="${esc(s.id)}" title="删除">${icon('trash')}</button>
          </div>
        </div>
        <div class="sub-foot">
          <span>上次检查 <strong>${s.lastCheck ? relTime(s.lastCheck.at) : '尚未'}</strong></span>
          <span>下次 <strong>${s.enabled ? untilTime(s.nextCheckAt) : '已暂停'}</strong></span>
          <span>已见 <strong>${fmtCount(s.seenCount)}</strong></span>
          <span>累计下载 <strong>${fmtCount(s.totalDownloads)}</strong></span>
          ${lastOk ? `<span>上次新增 <strong>${fmtCount(s.lastCheck.newCount)}</strong> · 提交 <strong>${fmtCount(s.lastCheck.downloaded)}</strong></span>` : ''}
          <button class="sub-link" type="button" data-action="download-existing" data-id="${esc(s.id)}">补下现有</button>
        </div>
        ${hasError ? `<div class="sub-error">${icon('alert', 12)} ${esc(s.lastCheck.error || '检查失败')}</div>` : ''}
        ${s.needsSeed ? '<div class="sub-error amber">首次成功检查只记录现有条目，不会下载历史内容。之后才会自动下载新增匹配项。</div>' : ''}
      </article>`;
  }

  /* ============================================================
   * 补番：磁力 / 种子单次下载
   * ============================================================ */

  function hardlinkSubOffsetFromInput(input) {
    const raw = input ? String(input.value || '').trim() : '';
    if (!raw) return null;
    return Math.max(-999, Math.min(999, Math.trunc(Number(raw) || 0)));
  }

  function extraLibraryState(form) {
    const dest = $('#h-dest', form).value.trim();
    return !$('#h-enabled', form).checked || !($('#x-library', form)?.value || dest) ? '未启用' : '下载后自动入库';
  }

  function selectedLibrary(id) {
    return S.data?.paths.find((entry) => entry.id === id && entry.root);
  }

  function updateLibraryPreview(form) {
    if (form?.id !== 'sub-form') return;
    const library = selectedLibrary($('#f-path-preset', form)?.value);
    const output = $('#sub-library-preview', form);
    const downloadField = $('#f-savepath', form);
    const download = downloadField.value.trim();
    const template = library?.layout || '';
    const usesLibrary = !!library && !download;
    downloadField.placeholder = library ? '留空使用预设的存放布局' : '留空使用 qBittorrent 默认目录';
    $('#sub-library-options', form).hidden = !library;
    $('#sub-library-season-field', form).hidden = !usesLibrary || !template?.includes('${season}');
    $('#sub-series-field', form).hidden = !usesLibrary || !/\$\{(?:name|series|downloadFolder)\}/.test(template || '');
    const context = {
      libraryId: usesLibrary ? library.id : '',
      name: $('#f-name', form).value.trim(),
      seriesName: $('#sub-series', form).value.trim(),
      season: $('#sub-library-season', form).value,
    };
    const show = (label) => { output.innerHTML = `<div><strong>下载到</strong><code>${esc(label)}</code></div>`; };
    show(usesLibrary ? '正在展开目录…' : substituteNameInPath(download, context.name) || downloadPathLabel());
    previewLibraryFields(form, api, context, (result) => show(result.error || downloadPathLabel(result.import)));
  }

  function extraSources(form) {
    const magnets = $('#x-magnets', form).value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const files = Array.from($('#x-files', form).files || []);
    return [
      ...magnets.map((magnet) => ({
        key: magnet, magnet, label: new URLSearchParams(magnet.slice(magnet.indexOf('?') + 1)).get('dn') || magnet,
      })),
      ...files.map((file) => ({ key: `${file.name}:${file.size}:${file.lastModified}`, file, label: file.name })),
    ];
  }

  function extraPathInput(form, sources) {
    const season = Number($('#h-season', form).value) || 0;
    const libraryId = $('#x-library', form)?.value || '';
    const name = sources.length < 2 ? $('#f-name', form).value.trim() : '';
    return {
      libraryId,
      name,
      seriesName: $('#x-series', form).value.trim(),
      downloadFolder: $('#x-download-folder', form).value.trim(),
      downloadLibraryId: $('#x-download-library', form)?.value || '',
      savePath: substituteNameInPath($('#f-savepath', form).value.trim(), name),
      hardlinkDest: $('#h-dest', form).value.trim(),
      hardlinkEnabled: $('#h-enabled', form).checked,
      season,
      entries: sources.map(({ key, magnet, file }) => ({
        magnet,
        fileName: file?.name,
        season: sources.length > 1 ? (S.extraSeasons.get(key) ?? season) : season,
      })),
    };
  }

  function updateExtraBatch(form, sources, enabled) {
    const list = $('#x-batch-seasons', form);
    const show = enabled && sources.length > 1;
    list.hidden = !show;
    $('#x-season-label', form).textContent = show ? '默认季号' : '季号';
    if (!show) return;
    const keys = JSON.stringify(sources.map(({ key }) => key));
    if (list.dataset.sources === keys) return;
    list.dataset.sources = keys;
    list.innerHTML = `<span class="field-label">逐条设置季号</span>${sources.map(({ key, label }, index) => `
      <label class="input-group extra-season-row"><span title="${esc(label)}">${esc(label)}</span>
        <input class="input" type="number" min="0" max="999" step="1" data-extra-season="${index}" value="${S.extraSeasons.get(key) ?? ''}" placeholder="用上方季号" aria-label="第 ${index + 1} 个任务的季号">
      </label>`).join('')}`;
  }

  function updateHardlinkPreview() {
    const form = $('#extra-form');
    if (!form) return;
    $('#extra-library-state', form).textContent = extraLibraryState(form);
    const downloadLibrary = selectedLibrary($('#x-download-library', form)?.value);
    const downloadInput = $('#f-savepath', form);
    downloadInput.hidden = !!downloadLibrary;
    downloadInput.required = !downloadLibrary && !!$('#x-download-folder', form).value.trim();
    const library = selectedLibrary($('#x-library', form)?.value);
    const sources = extraSources(form);
    updateExtraBatch(form, sources, $('#h-enabled', form).checked && !!(library || $('#h-dest', form).value.trim()));
    const output = $('#x-library-preview', form);
    const input = extraPathInput(form, sources);
    const key = JSON.stringify([input, library, downloadLibrary]);
    if (key === form.dataset.pathPreview) return;
    form.dataset.pathPreview = key;
    output.textContent = '正在展开目录…';
    previewExtraPaths(form, api, input, (result) => {
      if (result.error) {
        output.textContent = result.error;
        delete form.dataset.pathPreview;
        return;
      }
      output.innerHTML = result.entries.map((entry) => `<section>
        ${result.entries.length > 1 ? `<strong>${esc(entry.name)}</strong>` : ''}
        ${entry.error ? `<p class="field-hint bad">${esc(entry.error)}</p>` : `<div><strong>下载到</strong><code>${esc(entry.savePath || downloadPathLabel())}</code></div>
          <div><strong>入库到</strong><code>${esc(entry.destResolved || '未启用')}</code></div>`}
      </section>`).join('');
    });
  }

  async function probeHardlinkDest() {
    const form = $('#extra-form');
    const output = $('#h-dest-probe', form);
    try {
      const body = extraPathInput(form, extraSources(form));
      const { entries } = await api('extras/preview-paths', { method: 'POST', body });
      const invalid = entries.find((entry) => entry.error);
      if (invalid) throw new Error(invalid.error);
      const targets = Array.from(new Set(entries.map((entry) => entry.destResolved).filter(Boolean)));
      if (!targets.length) throw new Error('请先设置入库目录并启用入库');
      const messages = [];
      let writable = true;
      for (const target of targets) {
        const { probe } = await api(`hardlink/probe?path=${encodeURIComponent(target)}`);
        messages.push(probe.message);
        writable = writable && probe.writable;
      }
      output.textContent = messages.join(' · ');
      output.classList.toggle('bad', !writable);
      toast(writable ? '入库目录可写' : '部分入库目录不可写', writable ? 'success' : 'warn');
    } catch (error) {
      output.textContent = error.message;
      output.classList.add('bad');
      toast(error.message, 'error', '目录检查');
    }
  }

  function openExtraForm(trigger) {
    if (S.extraSubmitting) {
      toast('补番任务正在提交', 'info');
      return;
    }
    const layer = openModal(extraFormHTML(S.data.paths, seriesOptions(S.data), S.data.hardlink), 'extra-compose', { returnFocus: trigger });
    const form = $('#extra-form', layer);
    $('#h-dest', form).value = S.data.hardlink?.defaultDest || '';
    if (S.extraDraft) {
      restoreViewDraft(form, S.extraDraft);
      S.modalEdited = true;
    }
    updateHardlinkPreview();
  }

  function readFileBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || '').replace(/^data:[^,]+,/, ''));
      reader.onerror = () => reject(new Error('读取文件失败'));
      reader.readAsDataURL(file);
    });
  }

  async function submitExtras(form) {
    if (S.extraSubmitting) return;
    S.extraSubmitting = true;
    const btn = form.querySelector('button[type="submit"]');
    const body = $('.modal-body', form);
    body.inert = true;
    await withBusy(btn, async () => {
      const sources = extraSources(form);
      if (!sources.length) {
        toast('请粘贴磁力链接，或选择 .torrent 文件', 'warn');
        return;
      }
      const input = extraPathInput(form, sources);
      const { entries, ...paths } = input;
      const preview = await api('extras/preview-paths', { method: 'POST', body: input });
      const invalid = preview.entries.find((entry) => entry.error);
      if (invalid) {
        toast(invalid.error, 'warn', invalid.name);
        return;
      }
      const payload = {
        ...paths,
        rename: !!$('#h-rename', form)?.checked,
        offset: Math.max(-999, Math.min(999, Math.trunc(Number($('#h-voffset', form)?.value) || 0))),
        subOffset: hardlinkSubOffsetFromInput($('#h-soffset', form)),
        category: $('#x-category', form)?.value.trim() || '',
        tags: $('#x-tags', form)?.value.trim() || '',
        paused: !!$('#x-paused', form)?.checked,
      };
      const errors = [];
      const failed = [];
      for (const [index, source] of sources.entries()) {
        const entry = entries[index];
        try {
          const body = { ...payload, ...entry };
          if (source.file) body.fileBase64 = await readFileBase64(source.file);
          await api(source.file ? 'extras/upload' : 'extras', { method: 'POST', body });
        } catch (error) {
          errors.push(`${preview.entries[index].name}：${error.message}`);
          failed.push({ ...source, season: entry.season });
        }
      }
      const ok = sources.length - failed.length;
      const open = $('#extra-form') === form;
      if (ok) toast(`已提交 ${ok} 个补番任务`, 'success');
      if (errors.length) toast(errors.slice(0, 2).join('；'), 'error', `有 ${errors.length} 个失败`);
      if (!errors.length) {
        S.extraSeasons.clear();
        S.extraDraft = null;
        if (open) closeModal({ discardExtraDraft: true });
      } else if (ok) {
        const draft = open ? captureViewDraft(form) : S.extraDraft;
        const files = failed.filter((source) => source.file).map((source) => source.file);
        const magnets = failed.filter((source) => source.magnet).map((source) => source.magnet).join('\n');
        S.extraSeasons = new Map(failed.map(({ key, season }) => [key, season]));
        for (const field of draft?.fields || []) {
          if (field.id === 'x-files') field.files = files;
          if (field.id === 'x-magnets') field.value = magnets;
          if (failed.length === 1 && field.id === 'h-season') field.value = String(failed[0].season);
          if (failed.length === 1 && field.id === 'f-name') field.value = '';
        }
        if (open && draft) {
          restoreViewDraft(form, draft);
          S.modalEdited = true;
          updateHardlinkPreview();
        }
      }
      await refresh({ soft: true });
      if (ok) await refreshExtrasStatus(null, true);
    });
    body.inert = false;
    S.extraSubmitting = false;
  }

  async function refreshExtrasStatus(btn, silent) {
    const run = async () => {
      try {
        const r = await api('extras/status', { method: 'POST', body: {} });
        if (r && Array.isArray(r.extras)) {
          S.data.extras = r.extras;
          renderChrome();
          if (S.view === 'extras') softRenderView();
        }
        if (!silent) toast(r && r.error ? `刷新失败：${r.error}` : '补番状态已刷新', r && r.error ? 'error' : 'success');
      } catch (e) {
        if (!silent) toast(e.message, 'error');
      }
    };
    if (btn) await withBusy(btn, run);
    else await run();
  }

  async function deleteExtra(id, withTorrent) {
    const x = (S.data.extras || []).find((e) => e.id === id);
    if (!x) return;
    const keptLinks = x.hardlink && x.hardlink.dest && (x.hardlink.linked || x.hardlink.existed)
      ? `（已硬链接到「${x.hardlink.dest}」的文件不会被删除，仍会保留）`
      : '';
    const confirmed = await askConfirm({
      title: withTorrent ? '删除 qB 任务' : '删除补番记录',
      message: withTorrent
        ? `确定删除「${x.name}」的 qBittorrent 任务（包含已下载文件）并移除记录吗？${keptLinks}`
        : `只删除「${x.name}」的补番记录，qBittorrent 里的任务会保留。${keptLinks}`,
      confirmText: withTorrent ? '删除任务和文件' : '删除记录',
      danger: true,
    });
    if (!confirmed) return;
    try {
      await api(`extras/${encodeURIComponent(id)}${withTorrent ? '?deleteTorrent=1&deleteFiles=1' : ''}`, { method: 'DELETE' });
      toast(withTorrent ? '已删除 qB 任务和记录' : '已删除补番记录', 'success');
      await refresh();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function saveHardlinkSettings(form) {
    const btn = form.querySelector('button[type="submit"]');
    await withBusy(btn, async () => {
      const payload = {
        mode: $('#hl-mode', form)?.value === 'mirror' ? 'mirror' : 'season',
        videoExts: ($('#hl-video-exts', form)?.value || '').trim(),
        subExts: ($('#hl-sub-exts', form)?.value || '').trim(),
        excludeDirs: ($('#hl-exclude-dirs', form)?.value || '').trim(),
        excludeTags: ($('#hl-exclude-tags', form)?.value || '').trim(),
        includeFonts: !!$('#hl-fonts', form)?.checked,
        stripRoot: !!$('#hl-strip', form)?.checked,
        renamePattern: ($('#hl-rename-pattern', form)?.value || '').trim(),
        defaultDest: ($('#hl-default-dest', form)?.value || '').trim(),
      };
      try {
        const r = await api('hardlink', { method: 'PUT', body: payload });
        if (r && r.hardlink) {
          const draft = S.extraDraft?.fields;
          const target = draft?.find((field) => field.id === 'h-dest');
          if (target && !draft.find((field) => field.id === 'x-library')?.value
            && target.value.trim() === (S.data.hardlink?.defaultDest || '')) {
            target.value = r.hardlink.defaultDest;
          }
          S.data.hardlink = r.hardlink;
        }
        toast('全局入库设置已保存', 'success');
        if ($('#hardlink-form') === form) closeModal();
        await refresh({ soft: true });
      } catch (e) {
        toast(e.message, 'error');
      }
    });
  }

  async function linkExtraNow(id) {
    const x = (S.data.extras || []).find((e) => e.id === id);
    try {
      const r = await api(`extras/${encodeURIComponent(id)}/hardlink`, { method: 'POST', body: {} });
      const res = (r && r.result) || {};
      const bits = [];
      if (res.linked) bits.push(`新建 ${res.linked} 个`);
      if (res.existed) bits.push(`${res.existed} 个已存在`);
      if (res.conflicts) bits.push(`${res.conflicts} 个被占用`);
      const text = bits.length ? `硬链接完成：${bits.join('，')}` : (res.note || res.error || '硬链接完成');
      toast(text, res.ok ? 'success' : 'warn', x ? x.name : '');
    } catch (e) {
      toast(e.message, 'error');
    }
    await refresh();
  }

  /* ============================================================
   * 补番外挂字幕库
   * ============================================================ */

  function readFilesAsBase64(fileList) {
    return Promise.all(Array.from(fileList || []).map((f) => new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve({ name: f.name, data: String(r.result || '').split(',')[1] || '' });
      r.onerror = () => reject(new Error(`读取文件失败：${f.name}`));
      r.readAsDataURL(f);
    })));
  }

  function subsResultToast(result) {
    const r = result || {};
    const bits = [];
    if (r.added && r.added.length) bits.push(`新增 ${r.added.length} 个文件`);
    if (r.skipped && r.skipped.length) bits.push(`跳过 ${r.skipped.length} 个（${r.skipped[0].reason || '不支持的类型'}）`);
    if (!bits.length) bits.push('没有可入库的文件');
    const link = r.link;
    if (link) {
      const lbits = [];
      if (link.linked) lbits.push(`硬链接 ${link.linked} 个`);
      if (link.copied) lbits.push(`复制 ${link.copied} 个`);
      if (link.existed) lbits.push(`${link.existed} 个已存在`);
      if (link.conflicts) lbits.push(`${link.conflicts} 个被占用`);
      bits.push(lbits.length ? `已重新硬链接：${lbits.join('，')}` : `硬链接：${link.error || '没有变化'}`);
    } else if (r.added && r.added.length) {
      bits.push('补番未下载完或未设置硬链接目录，之后链接时会自动带上');
    }
    toast(bits.join('；'), link && link.error ? 'warn' : (r.added && r.added.length ? 'success' : 'warn'), '字幕');
  }

  function openExtraSubsModal(id) {
    if (!(S.data.extras || []).some((e) => e.id === id)) return;
    S.extraSubsId = id;
    renderExtraSubsModal();
  }

  function renderExtraSubsModal() {
    const x = (S.data.extras || []).find((e) => e.id === S.extraSubsId);
    if (!x) { closeModal(); return; }
    const subs = x.subs || [];
    const rows = subs.map((s) => `
      <div class="subs-row" data-key="${esc(s.name)}">
        <span class="subs-name mono" title="${esc(s.name)}">${esc(s.name)}</span>
        <span class="subs-size faint">${fmtBytes(s.size)}</span>
        <button class="icon-btn" type="button" data-action="extra-subs-delete" data-id="${esc(x.id)}" data-name="${esc(s.name)}" title="删除">${icon('trash', 14)}</button>
      </div>`).join('');
    openModal(`
      <div class="modal-backdrop" data-backdrop="modal">
        <div class="modal" role="dialog" aria-modal="true">
          <div class="modal-head">
            <div>
              <div class="modal-title">字幕管理 · ${esc(x.name)}</div>
              <div class="modal-sub">字幕存进应用数据目录，硬链接/重命名与种子内字幕同一套逻辑；跨分区时小文件自动改为复制</div>
            </div>
            <button class="icon-btn" type="button" data-action="close-modal" title="关闭">${icon('x')}</button>
          </div>
          <div class="modal-body">
            <div class="field">
              <label class="field-label">已入库 <span class="tip">${subs.length ? `${subs.length} 个文件` : '还没有'}</span></label>
              ${subs.length ? `<div class="subs-list">${rows}</div>` : '<div class="field-hint">字幕会跟随补番一起链接到媒体库；支持 .ass / .srt / .ssa / .vtt / .sup 与字体文件</div>'}
              ${subs.length ? `<div class="btn-row"><button class="btn btn-sm btn-ghost" data-action="extra-subs-clear" data-id="${esc(x.id)}">${icon('trash', 13)}全部删除</button></div>` : ''}
            </div>
            <div class="field">
              <label class="field-label" for="extra-subs-file">批量上传 <span class="tip">字幕/字体文件或 zip / tar / tar.gz 压缩包，自动解压</span></label>
              <input class="input" id="extra-subs-file" type="file" multiple data-id="${esc(x.id)}"
                accept=".ass,.srt,.ssa,.vtt,.sup,.ttf,.otf,.ttc,.zip,.tar,.tgz">
              <div class="field-hint">保留压缩包内的目录层级；同一集多份字幕（简/繁/日）会按语言后缀自动区分</div>
            </div>
            <div class="field">
              <label class="field-label" for="extra-subs-url">从链接下载 <span class="tip">直链字幕文件或 zip/tar 压缩包，≤ 96MB</span></label>
              <div class="btn-row">
                <input class="input mono" id="extra-subs-url" placeholder="https://…/subs.zip 或 …/01.ass" spellcheck="false">
                <button class="btn" type="button" data-action="extra-subs-fetch" data-id="${esc(x.id)}">${icon('download', 14)}抓取</button>
              </div>
              ${x.hardlink && x.hardlink.dest ? '' : '<div class="field-hint">这条补番还没有设置硬链接目录：字幕会先入库，设置目录并链接时会一起带上</div>'}
            </div>
          </div>
        </div>
      </div>`, 'extra-subs');
  }

  async function extraSubsUpload(id, inputEl) {
    const files = inputEl && inputEl.files ? inputEl.files : null;
    if (!files || !files.length) return;
    await withBusy(null, async () => {
      try {
        const payload = await readFilesAsBase64(files);
        const r = await api(`extras/${encodeURIComponent(id)}/subs/upload`, { method: 'POST', body: { files: payload } });
        subsResultToast(r);
        await refresh();
        if (S.modal && S.modal.type === 'extra-subs') renderExtraSubsModal();
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        if (inputEl) inputEl.value = '';
      }
    });
  }

  async function extraSubsFetch(id) {
    const input = $('#extra-subs-url');
    const url = input ? input.value.trim() : '';
    if (!url) { toast('请先粘贴字幕下载链接', 'warn'); return; }
    await withBusy(null, async () => {
      try {
        const r = await api(`extras/${encodeURIComponent(id)}/subs/fetch`, { method: 'POST', body: { url } });
        subsResultToast(r);
        await refresh();
        if (S.modal && S.modal.type === 'extra-subs') renderExtraSubsModal();
      } catch (e) {
        toast(e.message, 'error');
      }
    });
  }

  async function editExtraHardlink(id) {
    const x = (S.data.extras || []).find((e) => e.id === id);
    if (!x) return;
    const h = x.hardlink || {};
    const values = await askForm({
      title: '入库设置',
      message: '目标目录可使用 ${series} 和 ${season}。留空可关闭入库，已入库的文件会保留。',
      advanced: S.data.hardlink?.mode === 'mirror' ? '' : '集数与命名',
      fields: [
        {
          key: 'dest',
          label: '目标目录',
          value: h.layout || h.dest || '',
          placeholder: '/pathb/动画/${series}/Season ${season}',
          mono: true,
        },
        {
          key: 'seriesName',
          label: '系列目录名',
          value: x.seriesName || '',
          placeholder: x.name,
        },
        {
          key: 'season',
          label: '季',
          value: String(h.season ?? 1),
          type: 'number',
        },
        {
          key: 'enabled',
          label: '下载完成后自动入库',
          type: 'check',
          value: h.enabled !== false,
        },
        {
          key: 'rename',
          label: '按集数重命名',
          type: 'check',
          value: !!h.rename,
          advanced: true,
        },
        {
          key: 'offset',
          label: '集数偏移',
          type: 'number',
          value: String(h.offset || 0),
          hint: '01–12 对应 13–24 时，填 12',
          advanced: true,
        },
        {
          key: 'subOffset',
          label: '字幕偏移',
          type: 'number',
          value: h.subOffset == null ? '' : String(h.subOffset),
          hint: '留空跟随集数偏移。字幕已用目标集数时，填 0',
          advanced: true,
        },
      ],
      confirmText: '保存',
    });
    if (!values || typeof values !== 'object') return;
    const season = Math.max(0, Math.trunc(Number(values.season) || 0));
    const clampOffset = (v) => Math.max(-999, Math.min(999, Math.trunc(Number(v) || 0)));
    const subOffsetRaw = String(values.subOffset ?? h.subOffset ?? '').trim();
    try {
      await api(`extras/${encodeURIComponent(id)}/hardlink`, {
        method: 'PUT',
        body: {
          dest: values.dest,
          seriesName: values.seriesName,
          season,
          enabled: !!values.enabled,
          rename: !!(values.rename ?? h.rename),
          offset: clampOffset(values.offset ?? h.offset),
          subOffset: subOffsetRaw === '' ? null : clampOffset(subOffsetRaw),
        },
      });
      toast('入库设置已更新', 'success');
      await refresh();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  /* ============================================================
   * 搜索番剧（站点搜索 → 选发布组 → 预填追番）
   * ============================================================ */

  /** 单集体积范围；只有一个样本或差异很小时只显示一个值 */
  function sizeRangeText(min, max) {
    const lo = Number(min) || 0;
    const hi = Number(max) || 0;
    if (!lo || !hi) return '';
    if (hi <= lo || hi - lo <= Math.max(1024 * 1024, hi * 0.01)) return fmtBytes(hi);
    return `${fmtBytes(lo)}–${fmtBytes(hi)}`;
  }

  /** 字幕组发布的体积说明：单集范围，有合集时补上合集合计大小 */
  function subgroupSizeText(s) {
    const parts = [];
    const single = sizeRangeText(s.sizeMin, s.sizeMax);
    if (single) parts.push(`单集 ${single}`);
    if (s.batchSize) parts.push(`合集 ${fmtBytes(s.batchSize)}`);
    return parts.join(' · ');
  }

  /** 「本次匹配」标签：只在搜索页里出现、RSS 无近期条目的结果不显示「0 条」 */
  function matchChipHTML(g) {
    const matched = Number(g.matched || g.hitCount || 0);
    if (matched) return `<span class="chip accent">本次匹配 ${matched} 条</span>`;
    if (g.fromWorks) {
      return '<span class="chip muted" title="这条只出现在站点搜索页：RSS 搜索里没有它的近期条目，所以本次匹配为 0 条">仅搜索页收录</span>';
    }
    return '';
  }

  /** 搜索等待中的骨架卡片，避免长时间只有一行小字 */
  function searchSkeletonHTML(count) {
    return `<div class="search-list search-skeleton">${Array.from({ length: count }, () => `
      <div class="search-hit is-ghost">
        <div class="search-cover search-cover-empty"></div>
        <div class="search-main">
          <span class="sk-line" style="width:38%"></span>
          <span class="sk-line" style="width:62%"></span>
          <div class="sk-chips"><span class="sk-chip"></span><span class="sk-chip"></span><span class="sk-chip"></span></div>
        </div>
      </div>`).join('')}</div>`;
  }

  function searchProgressHTML() {
    return `
      <div class="search-progress">
        <div class="search-progress-head">
          <span class="spinner"></span>
          <span class="search-stage">${esc(S.searchStage || '正在搜索站点…')}</span>
        </div>
      </div>
      ${searchSkeletonHTML(3)}`;
  }

  function searchResultsHTML() {
    if (S.searchLoading) return searchProgressHTML();
    if (S.searchError) {
      return `<div class="notice red">${icon('alert')}<div>${esc(S.searchError)}</div></div>`;
    }
    const r = S.searchResult;
    if (!r) return '';
    if (!r.results.length) {
      return '<div class="qb-empty">没有找到匹配的番剧，换个关键词或到站点确认名字。</div>';
    }
    return `
      <div class="search-summary small faint">搜索「${esc(r.query)}」：${r.results.length} 部番剧 / ${r.totalEpisodes} 条单集 · ${esc(r.baseName || '')}</div>
      ${S.searchPending ? '<div class="search-pending small"><span class="spinner"></span> 正在补齐字幕组精确体积…</div>' : ''}
      <div class="search-list">
        ${r.results.map((g) => `
          <article class="search-hit">
            ${g.cover ? `<img class="search-cover" src="${API}image?url=${encodeURIComponent(g.cover)}" alt="" loading="lazy" onerror="this.remove()">` : '<div class="search-cover search-cover-empty"></div>'}
            <div class="search-main">
              <div class="search-title-row">
                <span class="search-title">${esc(g.title || `番剧 ${g.bangumiId}`)}</span>
                ${g.airWeekday ? `<span class="chip">${icon('clock')}${esc(g.airWeekday)}</span>` : ''}
                ${g.episodeTotal ? `<span class="chip">全 ${g.episodeTotal} 话</span>` : (g.episodes ? `<span class="chip">全 ${esc(g.episodes)} 话</span>` : '')}
                ${matchChipHTML(g)}
              </div>
              <div class="search-sub small faint">${esc(g.homeUrl || '')}</div>
              <div class="subgroup-list">
                ${g.subgroups.map((s) => {
    const sizeLine = subgroupSizeText(s);
    const singleRange = sizeRangeText(s.sizeMin, s.sizeMax);
    const tooltip = [
      s.episodeText ? `收录：第 ${s.episodeText} 集` : '',
      s.matched ? `本次搜索匹配 ${s.matched} 条` : '',
      s.countSource === 'rss' ? '集数按字幕组 RSS 统计' : (s.countSource ? '集数按番组主页统计' : ''),
      s.batch ? '含合集' : '',
      singleRange ? `单集 ${singleRange}` : '',
      s.batchSize ? `合集 ${fmtBytes(s.batchSize)}${s.batchLabel && s.batchLabel !== '合集' ? `（${s.batchLabel}）` : ''}` : '',
      s.sampleTitle || s.rssUrl || '',
    ].filter(Boolean).join(' · ');
    return `
                  <button class="subgroup-chip ${s.matched ? 'hit' : ''}${sizeLine ? ' has-size' : ''}" type="button"
                    data-action="pick-subgroup"
                    data-base="${esc(r.baseId)}"
                    data-bangumi="${esc(g.bangumiId)}"
                    data-subgroup="${esc(s.id)}"
                    data-title="${esc(g.title || '')}"
                    title="${esc(tooltip)}">
                    <span class="subgroup-head">
                      <strong>${esc(s.name)}</strong>
                      <span>${s.episodeCount ? `全 ${s.episodeCount} 集` : (s.matched ? `匹配 ${s.matched} 条` : '全部')}</span>
                    </span>
                    ${sizeLine ? `<span class="subgroup-size">${esc(sizeLine)}</span>` : ''}
                  </button>`;
  }).join('')}
              </div>
            </div>
          </article>`).join('')}
      </div>`;
  }

  function renderSearchResults() {
    const box = $('#search-results');
    if (box) box.innerHTML = searchResultsHTML();
  }

  /* 搜索历史：只存在浏览器本地，换设备/清缓存就没了，不需要进配置 */
  const SEARCH_HISTORY_KEY = 'anirss:search-history';
  const SEARCH_HISTORY_MAX = 8;

  function readSearchHistory() {
    try {
      const raw = localStorage.getItem(SEARCH_HISTORY_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list)
        ? list.filter((x) => typeof x === 'string' && x.trim()).slice(0, SEARCH_HISTORY_MAX)
        : [];
    } catch {
      return [];
    }
  }

  function rememberSearch(query) {
    const q = String(query || '').trim();
    if (!q) return;
    const rest = readSearchHistory().filter((x) => x.toLowerCase() !== q.toLowerCase());
    try {
      localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify([q, ...rest].slice(0, SEARCH_HISTORY_MAX)));
    } catch { /* 隐私模式写不了，忽略 */ }
  }

  function clearSearchHistory() {
    try { localStorage.removeItem(SEARCH_HISTORY_KEY); } catch { /* 同上 */ }
  }

  function renderSearchHistory() {
    const box = $('#search-history');
    if (!box) return;
    const items = readSearchHistory();
    box.innerHTML = items.length
      ? `${items.map((q) => `<button class="chip chip-btn" type="button" data-action="search-history" data-query="${esc(q)}">${esc(q)}</button>`).join('')
      }<button class="icon-btn search-history-clear" type="button" data-action="search-history-clear" title="清除搜索历史">${icon('trash', 13)}</button>`
      : '';
  }

  function openSearchModal() {
    const d = S.data;
    if (!d.bases.length) {
      toast('暂无可用站点', 'warn');
      return;
    }
    S.searchResult = null;
    S.searchError = '';
    S.searchLoading = false;
    S.searchPending = false;
    S.searchStage = '';
    const preferred = d.bases.find((b) => /mikan/i.test(b.url)) || d.bases[0];
    openModal(`
      <div class="modal-backdrop" data-backdrop="modal">
        <div class="modal" role="dialog" aria-modal="true">
          <div class="modal-head">
            <div>
              <div class="modal-title">搜索番剧</div>
            </div>
            <button class="icon-btn modal-close" data-action="close-modal">${icon('x')}</button>
          </div>
          <div class="modal-body">
            <form id="search-form" class="form" autocomplete="off">
              <div class="form-grid">
                <div class="field">
                  <label class="field-label" for="search-base">站点</label>
                  <select class="select" id="search-base">
                    ${d.bases.map((b) => `<option value="${esc(b.id)}" ${b.id === preferred.id ? 'selected' : ''}>${esc(b.name)} — ${esc(b.url)}</option>`).join('')}
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="search-q">番剧名</label>
                  <input class="input" id="search-q" placeholder="例如：久留美" maxlength="60">
                </div>
              </div>
              <div class="btn-row">
                <button class="btn btn-primary" type="submit">${icon('search')}搜索</button>
              </div>
            </form>
            <div id="search-history" class="search-history"></div>
            <div id="search-results">${searchResultsHTML()}</div>
          </div>
        </div>
      </div>`, 'search');
    renderSearchHistory();
    setTimeout(() => { const el = $('#search-q'); if (el) el.focus(); }, 50);
  }

  async function runSearch(form) {
    const q = $('#search-q', form)?.value.trim() || '';
    const baseId = $('#search-base', form)?.value || '';
    if (!q) {
      toast('请输入番剧名', 'warn');
      return;
    }
    const btn = form.querySelector('button[type="submit"]');
    if (btn && btn.dataset.busy === '1') return;
    // 每次搜索一个序号：慢请求回来时如果已经不是最新那次，直接丢弃
    const seq = ++S.searchSeq;
    const query = `search?q=${encodeURIComponent(q)}&baseId=${encodeURIComponent(baseId)}`;

    S.searchResult = null;
    S.searchError = '';
    S.searchLoading = true;
    S.searchPending = false;
    S.searchStage = '正在搜索站点…';
    rememberSearch(q);
    renderSearchHistory();
    renderSearchResults();
    if (btn) {
      btn.dataset.busy = '1';
      btn.classList.add('is-busy');
      btn.disabled = true;
    }

    try {
      // 第一阶段：番剧 / 发布组 / 主页大小，先让结果可见
      let core;
      try {
        core = await api(`${query}&phase=core`);
      } catch (e) {
        if (seq !== S.searchSeq) return;
        S.searchLoading = false;
        S.searchError = e.message;
        renderSearchResults();
        return;
      } finally {
        if (seq === S.searchSeq && btn) {
          btn.classList.remove('is-busy');
          btn.disabled = false;
          delete btn.dataset.busy;
        }
      }
      if (seq !== S.searchSeq) return;
      S.searchResult = core;
      S.searchLoading = false;
      S.searchPending = !!core.pending && core.results.length > 0;
      S.searchStage = '正在补齐字幕组体积…';
      renderSearchResults();

      // 第二阶段：字幕组 RSS 的精确集数 / 种子体积，回来后原地替换
      if (!S.searchPending) return;
      try {
        const full = await api(`${query}&phase=full`);
        if (seq !== S.searchSeq) return;
        S.searchResult = full;
        S.searchPending = false;
        renderSearchResults();
      } catch (e) {
        if (seq !== S.searchSeq) return;
        S.searchPending = false;
        renderSearchResults();
        toast(`体积统计未完成，先显示番组主页大小：${e.message}`, 'warn');
      }
    } finally {
      if (seq === S.searchSeq && btn && btn.dataset.busy === '1') {
        btn.classList.remove('is-busy');
        btn.disabled = false;
        delete btn.dataset.busy;
      }
    }
  }

  function pickSubgroup(el) {
    const baseId = el.dataset.base || '';
    const bangumiId = el.dataset.bangumi || '';
    const subgroupId = el.dataset.subgroup || '';
    const title = el.dataset.title || '';
    if (!bangumiId || !subgroupId) return;
    // 不丢占位记录：关搜索弹窗只清 DOM，表单弹窗复用同一条占位记录，
    // 手机上按返回仍是先关表单，而不是直接退出
    closeModal({ skipGuard: true, animate: false });
    openSubModal(null, {
      reuseGuard: true,
      prefill: {
        baseId,
        path: `RSS/Bangumi?bangumiId=${bangumiId}&subgroupid=${subgroupId}`,
        name: title,
      },
    });
    toast('已填好站点、追番路径和名称，确认正则与下载目录后创建即可', 'info', '下一步');
  }

  /* ============================================================
   * 下载记录
   * ============================================================ */

  function viewDownloads() {
    const d = S.data;
    const all = d.downloads || [];
    let list = all;
    if (S.downloadFilter === 'ok') list = all.filter((x) => x.status === 'ok');
    else if (S.downloadFilter === 'failed') list = all.filter((x) => x.status === 'failed');
    else if (S.downloadFilter === 'pending') list = all.filter((x) => x.status === 'pending');
    const failed = all.filter((x) => x.status === 'failed').length;

    return `
      ${pageHeader({
    title: '下载记录', iconName: 'nav-downloads', description: '「已提交」表示 qBittorrent 已接收任务。下载进度请在 qBittorrent 查看。',
    actions: all.length ? `<button class="btn btn-danger" type="button" data-action="clear-downloads">${icon('trash')}清空记录</button>` : '',
  })}

      <div class="toolbar">
        <div class="filters">
          <button class="filter ${S.downloadFilter === 'all' ? 'active' : ''}" data-action="filter-download" data-filter="all">全部 <span class="faint">${all.length}</span></button>
          <button class="filter ${S.downloadFilter === 'ok' ? 'active' : ''}" data-action="filter-download" data-filter="ok">已提交</button>
          <button class="filter ${S.downloadFilter === 'failed' ? 'active' : ''}" data-action="filter-download" data-filter="failed">失败 ${failed ? `<span class="faint">${failed}</span>` : ''}</button>
          <button class="filter ${S.downloadFilter === 'pending' ? 'active' : ''}" data-action="filter-download" data-filter="pending">提交中</button>
        </div>
        <div class="small faint">今日 ${d.stats.downloadsToday} 条 · 累计 ${d.stats.downloadsTotal} 条成功</div>
      </div>

      ${all.length === 0 ? `
        <div class="empty">
          <div class="empty-icon">${icon('download', 30)}</div>
          <h3>还没有下载记录</h3>
          <p>追番检查到新匹配条目并成功提交后，会在这里留下记录。失败的条目可以手动重试。</p>
          <div class="empty-actions"><a class="btn btn-primary" href="#/subs">${icon('rss')}去管理追番</a></div>
        </div>` : list.length === 0 ? `
        <div class="empty">
          <div class="empty-icon">${icon('search', 28)}</div>
          <h3>没有符合筛选的记录</h3>
          <p>换一个状态筛选看看。</p>
          <div class="empty-actions"><button class="btn" data-action="filter-download" data-filter="all">查看全部</button></div>
        </div>` : `
        <div class="card">
          <div class="card-body" style="padding:4px 0 0">
            <div class="table-wrap download-table">
              <table class="table">
                <thead><tr><th>条目</th><th>追番</th><th>下载目录</th><th>时间</th><th>状态</th><th class="t-actions">操作</th></tr></thead>
                <tbody>${list.map((x) => `
                  <tr data-key="${esc(x.id)}">
                    <td>
                      <div class="t-title" title="${esc(x.title)}">${x.episodeLabel ? `<span class="chip accent t-ep">${esc(x.episodeLabel)}</span> ` : ''}${esc(x.title)}</div>
                      ${x.error ? `<div class="t-sub" style="color:var(--red);max-width:420px">${esc(x.error)}</div>` : `<div class="t-sub">${esc(x.mode === 'magnet' ? '磁力链接' : x.mode === 'url' ? 'URL 提交' : '种子文件')}</div>`}
                    </td>
                    <td><span class="small muted">${esc(x.subName || '—')}</span></td>
                    <td><div class="cell-path" title="${esc(x.savePath || '')}">${esc(x.savePath || 'qB 默认')}</div></td>
                    <td class="t-time">${fmtDate(x.createdAt)}</td>
                    <td>${downloadBadge(x.status)}</td>
                    <td class="t-actions">
                      ${x.status === 'failed' ? `<button class="btn btn-sm" data-action="retry-download" data-id="${esc(x.id)}">${icon('refresh', 13)}重试</button>` : ''}
                      ${(x.status === 'ok' || x.status === 'duplicate') && x.dedupe !== false ? `<button class="btn btn-sm btn-ghost" data-action="allow-redownload" data-id="${esc(x.id)}" title="qB 里删掉任务后，点这里让该条目可以重新下载">${icon('refresh', 13)}允许重下</button>` : ''}
                    </td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>
            <div class="download-cards">${list.map(downloadCardHTML).join('')}</div>
          </div>
        </div>`}`;
  }

  function downloadCardHTML(x) {
    return `
      <div class="download-card" data-key="${esc(x.id)}">
        <div class="dc-head">
          ${downloadBadge(x.status)}
          <span class="dc-time">${fmtDate(x.createdAt)}</span>
        </div>
        <div class="dc-title">${esc(x.title)}</div>
        <div class="dc-meta">
          <span>${icon('rss', 11)}${esc(x.subName || '—')}</span>
          <span class="dc-path">${icon('folder', 11)}${esc(x.savePath || 'qB 默认路径')}</span>
        </div>
        ${x.error ? `<div class="dc-error">${esc(x.error)}</div>` : ''}
        <div class="dc-foot">
          <span class="faint">${esc(x.mode === 'magnet' ? '磁力链接' : x.mode === 'url' ? 'URL 提交' : '种子文件')}</span>
          ${x.status === 'failed' ? `<button class="btn btn-sm" data-action="retry-download" data-id="${esc(x.id)}">${icon('refresh')}重试</button>` : ''}
          ${(x.status === 'ok' || x.status === 'duplicate') && x.dedupe !== false ? `<button class="btn btn-sm btn-ghost" data-action="allow-redownload" data-id="${esc(x.id)}">${icon('refresh')}允许重下</button>` : ''}
        </div>
      </div>`;
  }

  /* ============================================================
   * 站点与媒体库
   * ============================================================ */

  function viewLibrary() {
    const d = S.data;
    return `
      ${pageHeader({ title: '站点与媒体库', iconName: 'folder', description: '媒体库预设可用于下载和入库。' })}

      <div class="stack">
        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">媒体库预设</div>
            </div>
            <button class="btn btn-sm" data-action="open-path">${icon('plus')}新增</button>
          </div>
          <div class="card-body" style="padding-top:12px">
            ${d.paths.length ? `<div class="preset-list">${d.paths.map((p) => {
    const used = d.subs.filter((s) => s.libraryId === p.id).length;
    const directory = p.root || p.path;
    return `
                <div class="preset-item">
                  <span class="preset-icon green">${icon('folder', 15)}</span>
                  <div class="preset-main">
                    <div class="preset-name">${esc(p.name)} ${p.isDefault ? '<span class="chip green">默认下载</span>' : ''} ${used ? `<span class="chip green">${used} 个追番</span>` : ''}</div>
                    <div class="preset-value" title="${esc(directory)}">${esc(directory)}</div>
                    <div class="preset-meta">存放布局 <code>${esc(p.layout || '直接使用目录')}</code></div>
                    <div class="preset-meta" data-library-check>${esc(p.root ? S.libraryChecks.get(p.root) || '' : '请编辑并修正旧目录')}</div>
                  </div>
                  <div class="preset-actions">
                    ${p.root ? `<button class="icon-btn" data-action="set-default-download" data-id="${esc(p.isDefault ? '' : p.id)}" title="${p.isDefault ? '取消默认下载目录' : '设为默认下载目录'}">${icon('bookmark')}</button>` : ''}
                    ${p.root ? `<button class="icon-btn" data-action="probe-library" data-id="${esc(p.id)}" title="检查媒体库目录">${icon('search')}</button>` : ''}
                    <button class="icon-btn" data-action="edit-path" data-id="${esc(p.id)}" title="编辑">${icon('edit')}</button>
                    <button class="icon-btn danger" data-action="delete-path" data-id="${esc(p.id)}" title="删除">${icon('trash')}</button>
                  </div>
                </div>`;
  }).join('')}</div>` : `
              <div class="qb-empty">还没有媒体库预设<br><button class="btn btn-sm" style="margin-top:10px" data-action="open-path">${icon('plus')}添加第一个</button></div>`}
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <div>
              <div class="card-title">内置站点</div>
            </div>
          </div>
          <div class="card-body" style="padding-top:12px">
            <div class="preset-list">${d.bases.map((b) => {
    const used = d.subs.filter((s) => s.baseId === b.id).length;
    return `
                <div class="preset-item">
                  <span class="preset-icon">${icon('server', 15)}</span>
                  <div class="preset-main">
                    <div class="preset-name">${esc(b.name)} ${used ? `<span class="chip accent">${used} 个追番</span>` : ''}</div>
                    <div class="preset-value" title="${esc(b.url)}">${esc(b.url)}</div>
                    ${b.note ? `<div class="preset-meta">${esc(b.note)}</div>` : ''}
                  </div>
                </div>`;
  }).join('')}</div>
            <div class="notice" style="margin-top:14px">
              ${icon('info')}
              <div>
                追番地址 = <strong>内置站点</strong> + <strong>路径</strong>。例如
                <code>https://mikanime.tv</code> + <code>RSS/Bangumi?bangumiId=3870&amp;subgroupid=203</code>
                <button class="btn btn-sm" style="margin-left:8px" data-action="copy" data-copy="https://mikanime.tv/RSS/Bangumi?bangumiId=3870&amp;subgroupid=203">${icon('copy')}复制示例</button>
              </div>
            </div>
          </div>
        </div>
      </div>`;
  }

  /* ============================================================
   * 设置
   * ============================================================ */

  function rememberUpdateVersion(version) {
    S.dismissedUpdateVersion = version;
    try { localStorage.setItem(DISMISSED_UPDATE_KEY, version); } catch { /* ignore */ }
  }

  function showUpdateReminder(result = S.updateResult) {
    const existing = $('#toast-root [data-update-version]');
    if (!result?.updateAvailable || S.view === 'connection') {
      existing?.remove();
      return;
    }
    if (S.modal || S.confirmResolve || document.visibilityState !== 'visible' || existing?.dataset.updateVersion === result.latestVersion) return;
    existing?.remove();
    let dismissed = S.dismissedUpdateVersion;
    try { dismissed = localStorage.getItem(DISMISSED_UPDATE_KEY) || dismissed; } catch { /* ignore */ }
    if (dismissed === result.latestVersion) return;
    const reminder = toast('前往发布页自行下载新版。', 'info', `发现 AniRSS 新版本 v${result.latestVersion}`, {
      href: result.releaseUrl,
      label: '前往发布页',
    });
    if (reminder) reminder.dataset.updateVersion = result.latestVersion;
  }

  function updateResultHTML() {
    if (S.updateCheck?.manual) return '<div class="notice">正在检查更新…</div>';
    const result = S.updateResult;
    if (!result) return '';
    if (result.error) return `<div class="notice amber">${icon('alert')}<span>${esc(result.error)}</span></div>`;
    const latest = `v${esc(result.latestVersion)}`;
    if (!result.updateAvailable) {
      const message = result.latestVersion === S.data.app.version ? '当前已是最新版本' : `当前版本高于最新发布版 ${latest}`;
      return `<div class="notice">${icon('check')}<span>${message}</span></div>`;
    }
    return `<div class="notice">${icon('info')}<div>
      <strong>发现新版本 ${latest}</strong>
      <div class="btn-row" style="margin-top:8px">
        <a class="btn btn-sm" href="${esc(safeUrl(result.releaseUrl))}" target="_blank" rel="noopener" data-action="update-release" data-version="${esc(result.latestVersion)}">${icon('external', 14)}前往发布页</a>
      </div>
    </div></div>`;
  }

  function renderUpdateResult() {
    const result = $('#update-result');
    if (result) result.innerHTML = updateResultHTML();
    $('[data-action="check-updates"]')?.setAttribute('aria-disabled', String(!!S.updateCheck?.manual));
  }

  async function checkForUpdates({ background = false } = {}) {
    if (S.updateCheck) {
      if (!background && !S.updateCheck.manual) {
        S.updateCheck.manual = true;
        renderUpdateResult();
      }
      return;
    }
    const epoch = S.authEpoch;
    const check = { manual: !background };
    S.updateCheck = check;
    if (check.manual) renderUpdateResult();
    try {
      const result = await api('updates/check', { method: 'POST', poll: background });
      if (epoch !== S.authEpoch) return;
      S.nextUpdateCheckAt = Date.now() + UPDATE_CHECK_INTERVAL;
      S.updateResult = result;
      showUpdateReminder(result);
    } catch (e) {
      if (epoch !== S.authEpoch || e.authHandled) return;
      S.nextUpdateCheckAt = Date.now() + UPDATE_CHECK_RETRY;
      if (check.manual) S.updateResult = { error: e.message };
    } finally {
      if (epoch === S.authEpoch) {
        S.updateCheck = null;
        renderUpdateResult();
      }
    }
  }

  function checkForUpdatesIfDue() {
    if (S.data && S.auth.authenticated && document.visibilityState === 'visible' && Date.now() >= S.nextUpdateCheckAt) {
      void checkForUpdates({ background: true });
    }
  }

  function viewConnection() {
    const d = S.data;
    const qb = d.qb;
    const appearance = document.documentElement.dataset.appearance;
    const proxy = d.proxy || { enabled: false, type: 'http', host: '', port: 0, username: '', hasPassword: false, noProxy: '', skipTlsVerify: false };
    const resultHTML = connResultHTML();
    const proxyResultHTML = proxyResultBlock();
    return `
      ${pageHeader({ title: '设置', iconName: 'nav-settings', description: '管理界面外观、下载连接、网络代理、访问安全和配置备份。' })}

      <div class="stack">
        <section class="card" aria-labelledby="appearance-title">
          <div class="card-head"><h2 class="card-title" id="appearance-title">界面外观</h2></div>
          <div class="card-body">
            <div class="seg" role="group" aria-label="界面风格">
              ${[['classic', '经典'], ['manga', '漫画']].map(([key, label]) => `<button class="seg-btn${appearance === key ? ' active' : ''}" type="button" data-action="set-appearance" data-appearance="${key}" aria-pressed="${appearance === key}">${label}</button>`).join('')}
            </div>
            <p class="field-hint">选择保存在当前浏览器，浅色和深色可用顶栏按钮单独切换。</p>
          </div>
        </section>

        <section class="card" aria-labelledby="updates-title">
          <div class="card-head">
            <h2 class="card-title" id="updates-title">软件更新</h2>
            <button class="btn btn-sm" type="button" data-action="check-updates" aria-disabled="${!!S.updateCheck?.manual}">${icon('refresh', 14)}检查更新</button>
          </div>
          <div class="card-body">
            <div class="kv-row"><span>当前版本</span><span>v${esc(d.app.version)}</span></div>
            <div id="update-result" role="status">${updateResultHTML()}</div>
          </div>
        </section>

        <div class="card conn-card">
          <div class="card-head">
            <div>
              <div class="card-title">qBittorrent WebUI</div>
            </div>
            <span class="status-pill" style="height:28px;font-size:10.5px">
              <span class="dot ${qb.verifiedAt ? 'green' : 'amber'}"></span>${qb.verifiedAt ? '已验证' : '未验证'}
            </span>
          </div>
          <div class="card-body">
            <form id="conn-form" class="form" autocomplete="off">
              <div class="form-grid">
                <div class="field full">
                  <label class="field-label" for="qb-base">WebUI 地址 <span class="req">*</span></label>
                  <input class="input mono" id="qb-base" value="${esc(qb.baseUrl || '')}" placeholder="http://127.0.0.1:8080" spellcheck="false">
                  <div class="field-hint">可以只填 <code>127.0.0.1:8080</code>，会自动补 <code>http://</code>。应用与 qBittorrent 在同一台机器时用 127.0.0.1；不在同一台时填局域网 IP。</div>
                </div>
                <div class="field">
                  <label class="field-label" for="qb-user">用户名</label>
                  <input class="input" id="qb-user" value="${esc(qb.username || '')}" placeholder="admin" autocomplete="username">
                </div>
                <div class="field">
                  <label class="field-label" for="qb-pass">密码</label>
                  <div class="input-group">
                    <input class="input" id="qb-pass" type="password" placeholder="${qb.hasPassword ? '已保存，留空则不修改' : '没有密码可留空'}" autocomplete="current-password">
                    <button class="btn" type="button" data-action="toggle-password" style="flex:0 0 auto">显示</button>
                  </div>
                </div>
              </div>

              <label class="check"><input type="checkbox" id="qb-skip" ${qb.skipTlsVerify ? 'checked' : ''}><span><strong>忽略 HTTPS 证书校验</strong><span class="check-hint">仅在使用自签名证书的 qBittorrent WebUI 时启用</span></span></label>
              ${qb.hasPassword ? '<label class="check"><input type="checkbox" id="qb-clear"><span><strong>清除已保存的密码</strong><span class="check-hint">勾选并保存后，将使用空密码连接</span></span></label>' : ''}

              <div class="btn-row" style="margin-top:2px">
                <button class="btn btn-primary" type="submit">${icon('check')}保存并测试</button>
                <button class="btn" type="button" data-action="test-qb">${icon('plug')}仅测试连接</button>
                ${qb.baseUrl ? `<a class="btn btn-ghost" href="${esc(safeUrl(qb.baseUrl))}" target="_blank" rel="noopener">${icon('external')}打开 WebUI</a>` : ''}
              </div>
            </form>
            <div id="conn-test-result">${resultHTML}</div>
          </div>
        </div>

        <div class="card conn-card">
          <div class="card-head">
            <div>
              <div class="card-title">网络代理</div>
              <div class="card-sub">RSS、种子、封面等应用出站请求走代理；qBittorrent 连接不受影响</div>
            </div>
            <span class="status-pill" style="height:28px;font-size:10.5px">
              <span class="dot ${proxy.enabled && proxy.configured ? 'green' : 'amber'}"></span>${proxy.enabled && proxy.configured ? esc(proxy.label || '已启用') : '未启用'}
            </span>
          </div>
          <div class="card-body">
            <form id="proxy-form" class="form" autocomplete="off">
              <label class="check"><input type="checkbox" id="proxy-enabled" ${proxy.enabled ? 'checked' : ''}><span><strong>启用网络代理</strong><span class="check-hint">支持 HTTP / HTTPS / SOCKS5；qBittorrent WebAPI 请求不经过代理</span></span></label>
              <div class="form-grid" style="margin-top:12px">
                <div class="field">
                  <label class="field-label" for="proxy-type">类型</label>
                  <select class="select" id="proxy-type">
                    <option value="http" ${proxy.type === 'http' ? 'selected' : ''}>HTTP</option>
                    <option value="https" ${proxy.type === 'https' ? 'selected' : ''}>HTTPS</option>
                    <option value="socks5" ${proxy.type === 'socks5' ? 'selected' : ''}>SOCKS5</option>
                  </select>
                </div>
                <div class="field">
                  <label class="field-label" for="proxy-host">代理地址</label>
                  <input class="input mono" id="proxy-host" value="${esc(proxy.host || '')}" placeholder="127.0.0.1 或 proxy.example.com" spellcheck="false">
                </div>
                <div class="field">
                  <label class="field-label" for="proxy-port">端口</label>
                  <input class="input" id="proxy-port" type="number" min="1" max="65535" value="${proxy.port || ''}" placeholder="7890">
                </div>
                <div class="field">
                  <label class="field-label" for="proxy-user">用户名</label>
                  <input class="input" id="proxy-user" value="${esc(proxy.username || '')}" autocomplete="off">
                </div>
                <div class="field">
                  <label class="field-label" for="proxy-pass">密码</label>
                  <input class="input" id="proxy-pass" type="password" placeholder="${proxy.hasPassword ? '已保存，留空不修改' : '没有密码可留空'}" autocomplete="new-password">
                </div>
                <div class="field full">
                  <label class="field-label" for="proxy-noproxy">不走代理 <span class="tip">逗号或换行分隔</span></label>
                  <input class="input mono" id="proxy-noproxy" value="${esc(proxy.noProxy || '')}" placeholder="localhost, 127.0.0.1, .lan" spellcheck="false">
                </div>
              </div>
              <label class="check"><input type="checkbox" id="proxy-skip" ${proxy.skipTlsVerify ? 'checked' : ''}><span><strong>忽略代理 HTTPS 证书校验</strong><span class="check-hint">仅在代理使用自签名证书时启用</span></span></label>
              ${proxy.hasPassword ? '<label class="check"><input type="checkbox" id="proxy-clear"><span><strong>清除已保存的代理密码</strong><span class="check-hint">勾选并保存后，将使用空密码</span></span></label>' : ''}
              <div class="btn-row" style="margin-top:2px">
                <button class="btn btn-primary" type="submit">${icon('check')}保存代理设置</button>
                <button class="btn" type="button" data-action="test-proxy">${icon('shield')}测试代理</button>
              </div>
            </form>
            <div id="proxy-test-result">${proxyResultHTML}</div>
          </div>
        </div>

        ${securityCardHTML(S.auth)}

        <div class="stack">
          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">如何开启 WebUI</div>
              </div>
            </div>
            <div class="card-body" style="padding-top:12px">
              <div class="help-list">
                <div class="help-step"><span class="help-num">1</span><div><strong>打开 qBittorrent 设置</strong><p>工具 → 选项 → Web UI（macOS：qBittorrent → 偏好设置）。</p></div></div>
                <div class="help-step"><span class="help-num">2</span><div><strong>启用 Web 用户界面</strong><p>勾选「Web 用户界面」，记下端口，例如 <code>8080</code>。需要账号密码时一并填写。</p></div></div>
                <div class="help-step"><span class="help-num">3</span><div><strong>填上面的地址</strong><p>本机：<code>http://127.0.0.1:8080</code>；NAS 或另一台电脑：<code>http://192.168.x.x:8080</code>。</p></div></div>
                <div class="help-step"><span class="help-num">4</span><div><strong>保存并测试</strong><p>验证成功后会显示 qBittorrent 版本与默认下载目录。</p></div></div>
              </div>
              <div class="notice amber" style="margin-top:14px">${icon('alert')}<div>如果提示 IP 被封禁，请在 qBittorrent 的 Web UI 设置里关闭「失败登录封禁」或等待解封。多次输错密码会触发临时封禁。</div></div>
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <div>
                <div class="card-title">数据与日志</div>
              </div>
              <div class="row-actions">
                <a class="btn btn-sm" href="${API}export">${icon('download')}导出配置</a>
                <button class="btn btn-sm btn-ghost" type="button" data-action="import-config">${icon('upload')}导入配置</button>
                <input type="file" id="import-file" accept="application/json,.json" class="hidden">
              </div>
            </div>
            <div class="card-body" style="padding-top:12px">
              <div class="kv-row"><span>数据目录</span><span>${esc(d.app.dataDir || '—')}</span></div>
              <div class="kv-row"><span>追番 / 下载</span><span>${d.stats.subs} / ${d.stats.downloadsTotal}</span></div>
              <details class="logs-details" style="margin-top:14px">
                <summary>查看运行日志（最近 ${Math.min(d.logs.length, 30)} 条）</summary>
                <div class="log-list">
                  ${(d.logs || []).slice(0, 30).map((l) => `
                    <div class="log-row">
                      <span class="log-time">${fmtClock(l.at)}</span>
                      <span class="log-level ${l.level}">${l.level}</span>
                      <span class="log-msg">${esc(l.msg)}</span>
                    </div>`).join('') || '<div class="qb-empty">暂无日志</div>'}
                </div>
              </details>
            </div>
          </div>
        </div>
      </div>`;
  }

  function connResultHTML() {
    const result = S.testResult || (S.data && S.data.qb.lastTest);
    if (!result) {
      return `<div class="conn-result"><div class="conn-result-head">${icon('info', 14)} 尚未测试连接</div></div>`;
    }
    if (result.ok) {
      const defaultPath = result.defaultSavePath || '';
      const exists = S.data?.paths.some((p) => p.root === defaultPath && !p.layout);
      return `
        <div class="conn-result ok">
          <div class="conn-result-head">${icon('check', 14)} 连接成功</div>
          <div class="kv">
            <div class="kv-row"><span>qBittorrent</span><span>${esc(result.version || '—')}</span></div>
            <div class="kv-row"><span>WebAPI</span><span>${esc(result.webapi || '—')}</span></div>
            ${defaultPath ? `<div class="kv-row"><span>默认下载目录</span><span>${esc(defaultPath)}</span></div>` : ''}
            <div class="kv-row"><span>测试时间</span><span>${result.at ? fmtDate(result.at) : '刚刚'}</span></div>
          </div>
          ${defaultPath && !exists ? `<button class="btn btn-sm" style="margin-top:10px" data-action="add-default-path" data-path="${esc(defaultPath)}">${icon('plus')}添加为媒体库预设</button>` : ''}
        </div>`;
    }
    return `
      <div class="conn-result err">
        <div class="conn-result-head">${icon('alert', 14)} 连接失败</div>
        <p>${esc(result.error || '未知错误')}</p>
      </div>`;
  }

  function renderConnectionResult() {
    const el = $('#conn-test-result');
    if (el) el.innerHTML = connResultHTML();
    renderProxyResult();
  }

  function proxyResultBlock() {
    const r = S.proxyTestResult;
    if (!r) {
      return `<div class="conn-result"><div class="conn-result-head">${icon('info', 14)} 尚未测试代理</div></div>`;
    }
    if (r.ok) {
      return `
        <div class="conn-result ok">
          <div class="conn-result-head">${icon('check', 14)} 代理可用</div>
          <div class="kv">
            <div class="kv-row"><span>测试地址</span><span>${esc(r.url || '')}</span></div>
            <div class="kv-row"><span>HTTP 状态</span><span>${esc(String(r.status || ''))}</span></div>
            <div class="kv-row"><span>大小 / 耗时</span><span>${fmtBytes(r.bytes || 0)} / ${Math.round((r.durationMs || 0))} ms</span></div>
            <div class="kv-row"><span>代理</span><span>${esc((r.proxy && r.proxy.label) || '—')}</span></div>
          </div>
        </div>`;
    }
    return `
      <div class="conn-result err">
        <div class="conn-result-head">${icon('alert', 14)} 代理测试失败</div>
        <p>${esc(r.error || '未知错误')}</p>
      </div>`;
  }

  function renderProxyResult() {
    const el = $('#proxy-test-result');
    if (el) el.innerHTML = proxyResultBlock();
  }

  function readProxyForm() {
    const enabled = !!$('#proxy-enabled')?.checked;
    const type = $('#proxy-type')?.value || 'http';
    const host = $('#proxy-host')?.value.trim() || '';
    const port = Number($('#proxy-port')?.value) || 0;
    const username = $('#proxy-user')?.value.trim() || '';
    const password = $('#proxy-pass')?.value || '';
    const noProxy = $('#proxy-noproxy')?.value.trim() || '';
    const skipTlsVerify = !!$('#proxy-skip')?.checked;
    const clearPassword = !!$('#proxy-clear')?.checked;
    if (enabled && (!host || !port)) throw new Error('启用代理时请填写代理地址和端口');
    return { enabled, type, host, port, username, password, noProxy, skipTlsVerify, clearPassword };
  }

  function proxyPayload(form) {
    const body = { ...form };
    if (!form.password) delete body.password;
    return body;
  }

  async function performProxyTest(body) {
    try {
      const r = await api('proxy/test', { method: 'POST', body: { ...body, url: 'https://mikanime.tv/' } });
      S.proxyTestResult = r;
      renderProxyResult();
      toast(r.ok ? `代理可用（HTTP ${r.status}，${Math.round(r.durationMs)} ms）` : `代理测试失败：${r.error}`, r.ok ? 'success' : 'error');
    } catch (e) {
      S.proxyTestResult = { ok: false, error: e.message };
      renderProxyResult();
      toast(e.message, 'error');
    }
  }

  async function runProxyTest(body, btn) {
    await withBusy(btn, () => performProxyTest(body));
  }

  async function importConfigFile(input) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    let payload;
    try {
      payload = JSON.parse(await file.text());
    } catch (e) {
      toast(`不是有效的 JSON 文件：${e.message}`, 'error');
      return;
    }
    const ok = await askConfirm({
      title: '导入配置',
      message: `会用「${file.name}」里的内容覆盖当前的媒体库预设、追番和补番记录（${S.data.subs.length} 个追番 → 导入文件的条数）。\n站点为应用内置（蜜柑计划 / 蜜柑计划(境外)），不受导入影响；导出文件不含 qBittorrent 与代理的密码，导入时会保留本机已保存的密码。建议先导出当前的配置作为备份。`,
      confirmText: '覆盖导入',
      danger: true,
    });
    if (!ok) return;
    try {
      const r = await api('import', { method: 'POST', body: payload });
      const t = r.totals || {};
      toast(`已导入：路径 ${t.paths || 0}、追番 ${t.subs || 0}、补番 ${t.extras || 0}`, 'success', '导入完成');
      await refresh();
      await loadQbStatus(true);
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function saveProxySettings(btn) {
    await withBusy(btn, async () => {
      let form;
      try { form = readProxyForm(); } catch (e) { toast(e.message, 'warn'); return; }
      const body = proxyPayload(form);
      try {
        await api('proxy', { method: 'PUT', body });
        S.formDirty = false;
        S.viewDirty = false;
        await refresh();
        toast('代理设置已保存', 'success');
        await performProxyTest(body);
      } catch (e) {
        toast(e.message, 'error');
      }
    });
  }

  async function testProxySettings(btn) {
    let form;
    try { form = readProxyForm(); } catch (e) { toast(e.message, 'warn'); return; }
    if (!form.enabled) { toast('请先勾选「启用网络代理」', 'warn'); return; }
    await runProxyTest(proxyPayload(form), btn);
  }

  /* ============================================================
   * 数据刷新 / qB 状态
   * ============================================================ */

  function stopPolling() {
    if (S.pollTimer) {
      clearInterval(S.pollTimer);
      S.pollTimer = null;
    }
    if (S.qbPollTimer) {
      clearInterval(S.qbPollTimer);
      S.qbPollTimer = null;
    }
  }

  function startPolling() {
    stopPolling();
    S.pollTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && S.auth.authenticated) {
        refresh({ soft: true, poll: true });
        checkForUpdatesIfDue();
      }
    }, 12000);
    S.qbPollTimer = setInterval(() => {
      if (document.visibilityState === 'visible' && S.auth.authenticated && S.view === 'overview' && S.data) {
        loadQbStatus(false, { poll: true });
      }
    }, 30000);
  }

  function clearBusinessState() {
    S.authEpoch++;
    stopPolling();
    S.data = null;
    S.qbStatus = null;
    S.qbLoading = false;
    S.refreshing = false;
    S.loadError = '';
    S.offlineNotified = false;
    S.etags.clear();
    S.renderedView = null;
    S.formDirty = false;
    S.viewDirty = false;
    S.drafts = {};
    S.testResult = null;
    S.proxyTestResult = null;
    S.updateResult = null;
    S.updateCheck = null;
    S.nextUpdateCheckAt = 0;
    $('#toast-root [data-update-version]')?.remove();
    S.drawer = null;
    S.modal = null;
    S.confirmResolve = null;
    const dr = $('#drawer-root');
    if (dr) dr.innerHTML = '';
    const mr = $('#modal-root');
    if (mr) mr.innerHTML = '';
    const view = $('#view');
    if (view) view.innerHTML = '';
  }

  function renderAuthGate() {
    const authRoot = $('#auth-root');
    const shell = $('#app-shell');
    if (!authRoot || !shell) return;
    shell.classList.add('hidden');
    authRoot.classList.remove('hidden');
    authRoot.innerHTML = authGateHTML(S.auth);
  }

  function showAppShell() {
    const authRoot = $('#auth-root');
    const shell = $('#app-shell');
    if (authRoot) {
      authRoot.classList.add('hidden');
      authRoot.innerHTML = '';
    }
    if (shell) shell.classList.remove('hidden');
  }

  function applyAuthStatus(st, errorText) {
    S.auth = {
      ...S.auth,
      checked: true,
      corrupt: !!st.corrupt,
      initialized: st.initialized !== false,
      authenticated: !!st.authenticated,
      username: st.username || S.auth.username || 'admin',
      sessionType: st.sessionType || '',
      csrfToken: st.csrfToken || S.auth.csrfToken || '',
      bypassEligible: !!st.bypassEligible,
      bypassPaused: !!st.bypassPaused,
      currentClientIp: st.currentClientIp || (st.security && st.security.currentClientIp) || '',
      security: st.security || null,
      securityError: '',
      error: errorText !== undefined ? errorText : (st.corrupt ? (st.error || '') : ''),
    };
  }

  function acceptSession(status) {
    S.authEpoch++;
    S.refreshing = false;
    S.qbLoading = false;
    S.updateCheck = null;
    S.auth.recovering = false;
    applyAuthStatus({ ...status, initialized: true, authenticated: true }, '');
  }

  function handleSessionLost(errData) {
    clearBusinessState();
    S.auth.authenticated = false;
    S.auth.checked = true;
    if (errData && errData.code === 'AUTH_CORRUPT') {
      S.auth.corrupt = true;
      S.auth.error = errData.error || '';
      renderAuthGate();
      return;
    }
    if (errData && errData.code === 'AUTH_SETUP_REQUIRED') {
      S.auth.initialized = false;
      S.auth.error = '';
    } else {
      S.auth.error = '登录状态已失效，请重新登录';
    }
    renderAuthGate();
    const epoch = S.authEpoch;
    api('auth/status')
      .then((st) => {
        if (epoch !== S.authEpoch) return;
        if (st.authenticated) {
          acceptSession(st);
          return enterAuthenticatedApp();
        }
        applyAuthStatus(st, S.auth.error);
        renderAuthGate();
      })
      .catch(() => {});
  }

  async function enterAuthenticatedApp() {
    const epoch = S.authEpoch;
    showAppShell();
    renderChrome();
    renderView();
    promptRecoveryCode();
    if (S.view === 'connection' && !S.auth.security) loadAuthSecurity();
    await refresh();
    if (epoch !== S.authEpoch || !S.auth.authenticated) return;
    checkForUpdatesIfDue();
    if (S.view === 'overview') await loadQbStatus();
    if (epoch === S.authEpoch && S.auth.authenticated) startPolling();
  }

  function promptRecoveryCode() {
    const security = S.auth.security;
    if (S.auth.sessionType !== 'password' || !security?.recoveryCodePrompt || S.modal) return;
    const skipPassword = security.canGenerateRecoveryCodeWithoutPassword;
    const layer = openModal(recoveryCodeModalHTML({ prompted: true, skipPassword }), 'recovery-code', {
      returnFocus: $('[data-action="open-recovery-code"]'),
    });
    if (skipPassword) layer?.querySelector('button[type="submit"]')?.focus();
  }

  async function loadAuthSecurity() {
    if (!S.auth.authenticated) return;
    const epoch = S.authEpoch;
    try {
      const r = await api('auth/security');
      if (epoch !== S.authEpoch) return;
      S.auth.security = r.security;
      S.auth.securityError = '';
    } catch (err) {
      if (epoch !== S.authEpoch || err.authHandled) return;
      S.auth.securityError = err.message;
    }
    if (S.view === 'connection' && !S.formDirty) renderView();
  }

  async function checkAuthAndBoot() {
    try {
      const st = await api('auth/status');
      applyAuthStatus(st, '');
      if (S.auth.corrupt) {
        clearBusinessState();
        renderAuthGate();
        return;
      }
      if (!S.auth.initialized) {
        clearBusinessState();
        renderAuthGate();
        return;
      }
      if (!S.auth.authenticated) {
        if (S.auth.bypassEligible && !S.auth.bypassPaused) {
          try {
            const session = await api('auth/bypass', { method: 'POST', body: {} });
            acceptSession(session);
            await enterAuthenticatedApp();
            return;
          } catch {
            // 免密进入失败时回退登录页
          }
        }
        clearBusinessState();
        renderAuthGate();
        return;
      }
      await enterAuthenticatedApp();
    } catch (e) {
      S.auth.checked = true;
      S.auth.authenticated = false;
      S.auth.error = e.message || '无法连接应用服务';
      renderAuthGate();
    }
  }

  async function refresh(options) {
    if (!S.auth.authenticated || S.refreshing) return;
    const epoch = S.authEpoch;
    S.refreshing = true;
    try {
      const data = await apiCached('state', { poll: !!(options && options.poll) });
      if (epoch !== S.authEpoch || !S.auth.authenticated) return;
      if (data === null) return; // 304：数据没变，跳过重建与重绘
      S.data = data;
      S.loadError = '';
      if (S.offlineNotified) {
        S.offlineNotified = false;
        toast('应用服务已恢复连接', 'success');
      }
      renderChrome();
      if (options && options.soft) softRenderView();
      else renderView();
    } catch (e) {
      if (epoch !== S.authEpoch || (e && e.authHandled)) return;
      S.loadError = e.message;
      if (!S.data) {
        renderFatal();
      } else {
        const wasOffline = S.offlineNotified;
        S.offlineNotified = true;
        renderChrome();
        if (!wasOffline) toast(e.message, 'error');
      }
    } finally {
      if (epoch === S.authEpoch) S.refreshing = false;
    }
  }

  async function loadQbStatus(force, options) {
    if (!S.auth.authenticated || !S.data || !S.data.qb.baseUrl || S.qbLoading) return;
    if (!S.data.qb.verifiedAt && !S.data.qb.lastTest) return;
    const epoch = S.authEpoch;
    S.qbLoading = true;
    try {
      const st = await api(`qb/status${force ? '?force=1' : ''}`, { poll: !!(options && options.poll) });
      if (epoch !== S.authEpoch || !S.auth.authenticated) return;
      S.qbStatus = st;
      if (S.view === 'overview') softRenderView();
    } catch (e) {
      if (epoch !== S.authEpoch || (e && e.authHandled)) return;
      S.qbStatus = { ok: false, error: e.message, at: Date.now() };
      if (S.view === 'overview') softRenderView();
    } finally {
      if (epoch === S.authEpoch) {
        S.qbLoading = false;
        updateConnectionChrome();
      }
    }
  }

  /* ============================================================
   * 事件分发
   * ============================================================ */

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const action = el.dataset.action;
    if (['open-sub', 'edit-sub', 'preview-form', 'save-sub', 'open-path', 'edit-path', 'copy'].includes(action)) {
      if (el.tagName === 'A') e.preventDefault();
    }
    handleAction(action, el, e).catch((err) => {
      if (err && err.message) toast(err.message, 'error');
    });
  });

  async function handleAction(action, el) {
    const id = el.dataset.id;
    switch (action) {
      case 'refresh':
        await refresh();
        await loadQbStatus(true);
        break;

      case 'logout':
        await withBusy(el, doLogout);
        break;

      case 'reload-auth-security':
        await withBusy(el, loadAuthSecurity);
        break;

      case 'logout-all':
        await doLogoutAll();
        break;

      case 'open-recovery-code':
        openModal(recoveryCodeModalHTML(S.auth.security || {}), 'recovery-code', { returnFocus: el });
        break;

      case 'auth-start-recovery':
      case 'auth-back-to-login':
        S.auth.recovering = action === 'auth-start-recovery';
        S.auth.error = '';
        renderAuthGate();
        $(S.auth.recovering ? '#auth-recover-code' : '#auth-login-pass')?.focus();
        break;

      case 'auth-bypass':
        await doBypassLogin(el);
        break;

      case 'append-current-ip': {
        const ip = el.dataset.ip || '';
        const ta = $('#sec-bypass-list');
        if (!ip || !ta) break;
        const lines = ta.value.split(/[\r\n,;]+/).map((s) => s.trim()).filter(Boolean);
        if (!lines.includes(ip)) {
          lines.push(ip);
          ta.value = lines.join('\n');
          S.formDirty = true;
        }
        break;
      }

      case 'toggle-theme': {
        const update = () => applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true);
        if (document.startViewTransition && !reducedMotion.matches) document.startViewTransition(update);
        else update();
        break;
      }

      case 'set-appearance':
        await withBusy(el, async () => {
          await window.anirssAppearance.setAppearance(el.dataset.appearance);
          paintStaticIcons($('#nav'));
          $$('[data-action="set-appearance"]').forEach((button) => {
            const active = button.dataset.appearance === document.documentElement.dataset.appearance;
            button.classList.toggle('active', active);
            button.setAttribute('aria-pressed', String(active));
          });
        });
        break;

      case 'toast-close':
        dismissToast(el.closest('.toast'));
        break;

      case 'copy': {
        const ok = await copyText(el.dataset.copy || '');
        toast(ok ? '已复制到剪贴板' : '复制失败，请手动选择复制', ok ? 'success' : 'error');
        break;
      }

      case 'open-sub':
        openSubModal(null);
        break;
      case 'open-search':
        openSearchModal();
        break;
      case 'search-history': {
        const form = $('#search-form');
        const input = $('#search-q');
        const q = el.dataset.query || '';
        if (!form || !input || !q) break;
        input.value = q;
        await runSearch(form);
        break;
      }
      case 'search-history-clear':
        clearSearchHistory();
        renderSearchHistory();
        break;
      case 'pick-subgroup':
        pickSubgroup(el);
        break;
      case 'extras-status':
        await refreshExtrasStatus(el);
        break;
      case 'extra-create':
        openExtraForm(el);
        break;
      case 'extra-global-settings':
        openModal(extraSettingsHTML(S.data.hardlink), 'extra-settings', { returnFocus: el });
        break;
      case 'extra-delete':
        await deleteExtra(id, false);
        break;
      case 'extra-hardlink':
        await linkExtraNow(id);
        break;
      case 'extra-hardlink-edit':
        await editExtraHardlink(id);
        break;
      case 'extra-subs':
        openExtraSubsModal(id);
        break;
      case 'extra-subs-fetch':
        await extraSubsFetch(id);
        break;
      case 'extra-subs-delete': {
        const name = el.dataset.name || '';
        await withBusy(el, async () => {
          try {
            await api(`extras/${encodeURIComponent(id)}/subs?name=${encodeURIComponent(name)}`, { method: 'DELETE' });
            await refresh();
            if (S.modal && S.modal.type === 'extra-subs') renderExtraSubsModal();
          } catch (e) {
            toast(e.message, 'error');
          }
        });
        break;
      }
      case 'extra-subs-clear': {
        const ok = await askConfirm({
          title: '清空字幕库',
          message: '删除这条补番入库的全部字幕/字体文件；已经链接到媒体库的副本会保留。',
          confirmText: '全部删除',
          danger: true,
        });
        if (!ok) break;
        await withBusy(el, async () => {
          try {
            await api(`extras/${encodeURIComponent(id)}/subs?all=1`, { method: 'DELETE' });
            toast('字幕库已清空', 'success');
            await refresh();
            if (S.modal && S.modal.type === 'extra-subs') renderExtraSubsModal();
          } catch (e) {
            toast(e.message, 'error');
          }
        });
        break;
      }
      case 'hardlink-probe':
        await probeHardlinkDest();
        break;
      case 'prompt-yes':
        resolveConfirm($('#prompt-input') ? $('#prompt-input').value.trim() : '');
        break;
      case 'prompt-no':
        resolveConfirm(false);
        break;
      case 'ask-yes': {
        const values = {};
        $$('[data-field]').forEach((el) => {
          if (el.type === 'checkbox') values[el.dataset.field] = !!el.checked;
          else values[el.dataset.field] = el.value.trim();
        });
        resolveConfirm(values);
        break;
      }
      case 'ask-no':
        resolveConfirm(false);
        break;
      case 'extra-delete-torrent':
        await deleteExtra(id, true);
        break;
      case 'extra-copy': {
        const x = (S.data.extras || []).find((e) => e.id === id);
        const text = x && x.magnet ? x.magnet : (x ? `magnet:?xt=urn:btih:${x.hash}` : '');
        const ok = await copyText(text || '');
        toast(ok ? '已复制磁力链接' : '复制失败，请手动复制', ok ? 'success' : 'error');
        break;
      }
      case 'open-example':
        openSubModal(null, { example: true });
        break;
      case 'open-connection':
        goRoute('#/connection');
        break;
      case 'edit-sub':
        openSubModal(id);
        break;
      case 'delete-sub': {
        const sub = S.data.subs.find((s) => s.id === id);
        if (!sub) break;
        const ok = await askConfirm({
          title: '删除追番',
          message: `确定删除「${sub.name}」吗？已下载记录和 qBittorrent 中的任务不会被删除。`,
          confirmText: '删除追番',
          danger: true,
        });
        if (!ok) break;
        await withBusy(el, async () => {
          await api(`subs/${encodeURIComponent(id)}`, { method: 'DELETE' });
          toast('追番已删除', 'success');
          await refresh();
        });
        break;
      }
      case 'check-sub': {
        await withBusy(el, async () => {
          const r = await api(`subs/${encodeURIComponent(id)}/check`, { method: 'POST', body: { includeExisting: true } });
          toastCheckResult(r);
          await refresh();
          await loadQbStatus(true);
          if (S.drawer && S.drawer.id === id) await refreshDrawer();
        });
        break;
      }
      case 'download-existing': {
        const sub = S.data.subs.find((s) => s.id === id);
        if (!sub) break;
        const ok = await askConfirm({
          title: '补下现有匹配',
          message: `会清空「${sub.name}」的已见记录和该追番的下载去重记录，然后立即检查并下载当前 RSS 中匹配的现有条目；qBittorrent 里已经存在同种子的仍会跳过。`,
          confirmText: '开始补下',
        });
        if (!ok) break;
        await withBusy(el, async () => {
          const r = await api(`subs/${encodeURIComponent(id)}/download-existing`, { method: 'POST', body: {} });
          toast(
            r.downloaded
              ? `已补下 ${r.downloaded} 条现有匹配${r.failed ? `，失败 ${r.failed} 条` : ''}`
              : (r.failed ? `补下失败 ${r.failed} 条` : '没有可补下的现有匹配'),
            r.failed ? 'error' : 'success',
          );
          await refresh();
          await loadQbStatus(true);
          if (S.drawer && S.drawer.id === id) await refreshDrawer();
        });
        break;
      }
      case 'preview-sub':
        openDrawer(id);
        break;
      case 'toggle-sub': {
        const sub = S.data.subs.find((s) => s.id === id);
        if (!sub) break;
        await withBusy(el, async () => {
          await api(`subs/${encodeURIComponent(id)}/toggle`, { method: 'POST', body: { enabled: !sub.enabled } });
          toast(sub.enabled ? '已暂停自动检查' : '已启用自动检查', 'info');
          await refresh();
        });
        break;
      }
      case 'filter-sub':
        S.subFilter = el.dataset.filter || 'all';
        renderView();
        break;
      case 'sub-view': {
        S.subView = el.dataset.view === 'grid' ? 'grid' : 'list';
        try { localStorage.setItem('anirss-subview', S.subView); } catch { /* ignore */ }
        renderView();
        break;
      }
      case 'filter-download':
        S.downloadFilter = el.dataset.filter || 'all';
        renderView();
        break;
      case 'check-all':
        await withBusy(el, async () => {
          const r = await api('check-all', { method: 'POST', body: {} });
          if (r.started > 0) toast(`已开始检查 ${r.started} 个追番，后台执行中`, 'success', '检查已排队');
          else if (r.total === 0) toast('没有启用的追番', 'warn');
          else toast('所有追番都在检查队列中', 'info');
          setTimeout(refresh, 1200);
          setTimeout(refresh, 6000);
          setTimeout(() => loadQbStatus(true), 6500);
        });
        break;

      case 'open-path':
        openPathModal(null);
        break;
      case 'edit-path':
        openPathModal(null, id);
        break;
      case 'add-default-path':
        openPathModal({ name: 'qB 默认', root: el.dataset.path || '', layout: '' });
        break;
      case 'set-default-download':
        await withBusy(el, () => saveDefaultDownload(id));
        break;
      case 'delete-path': {
        const p = S.data.paths.find((x) => x.id === id);
        if (!p) break;
        const ok = await askConfirm({
          title: '删除媒体库预设',
          message: `确定删除预设「${p.name}」吗？已有追番保存的路径不会被修改。`,
          confirmText: '删除预设',
          danger: true,
        });
        if (!ok) break;
        await withBusy(el, async () => {
          await api(`paths/${encodeURIComponent(id)}`, { method: 'DELETE' });
          toast('已删除媒体库预设', 'success');
          await refresh();
        });
        break;
      }
      case 'probe-library': {
        const library = selectedLibrary(id);
        if (!library) break;
        await withBusy(el, async () => {
          const { probe } = await api(`hardlink/probe?path=${encodeURIComponent(library.root)}`);
          const label = !probe.exists ? '根目录不存在或不可访问' : (probe.writable ? '根目录可写' : '根目录不可写');
          S.libraryChecks.set(library.root, label);
          const status = el.closest('.preset-item')?.querySelector('[data-library-check]');
          if (status) status.textContent = label;
          toast(probe.exists ? probe.message : '媒体库根目录不存在或无法访问', probe.exists && probe.writable ? 'success' : 'warn', library.name);
        });
        break;
      }
      case 'insert-library-variable': {
        const field = $('#path-layout');
        if (!field) break;
        field.setRangeText(el.dataset.value, field.selectionStart, field.selectionEnd, 'end');
        field.focus();
        field.dispatchEvent(new Event('input', { bubbles: true }));
        break;
      }

      case 'test-qb':
        await testConnection(el);
        break;
      case 'test-proxy':
        await testProxySettings(el);
        break;
      case 'check-updates':
        await checkForUpdates();
        break;
      case 'update-release':
        rememberUpdateVersion(el.dataset.version);
        break;
      case 'refresh-meta': {
        await withBusy(el, async () => {
          try {
            await api(`subs/${encodeURIComponent(id)}/meta`, { method: 'POST', body: {} });
            toast('封面/番组信息已刷新', 'success');
            await refresh();
            if (S.drawer && S.drawer.id === id) await refreshDrawer();
          } catch (e) {
            toast(e.message, 'error');
          }
        });
        break;
      }
      case 'toggle-password': {
        const input = $('#qb-pass');
        if (!input) break;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        el.textContent = show ? '隐藏' : '显示';
        break;
      }

      case 'close-modal':
        closeModal();
        break;
      case 'close-drawer':
        closeDrawer();
        break;
      case 'sub-mode':
        setSubMode(el.dataset.mode);
        break;
      case 'fill-example':
        fillSubExample();
        break;
      case 'insert-regex': {
        const target = el.dataset.target === 'exclude' ? '#f-exclude' : '#f-include';
        const area = $(target);
        if (!area) break;
        const value = el.dataset.value || '';
        area.value = area.value && !area.value.endsWith('\n') ? `${area.value}\n${value}` : area.value + value;
        area.dispatchEvent(new Event('input', { bubbles: true }));
        area.focus();
        area.selectionStart = area.selectionEnd = area.value.length;
        break;
      }
      case 'preview-form':
        await previewSubForm(el);
        break;
      case 'download-item':
        await downloadFromDrawer(el, el.dataset.key);
        break;
      case 'skip-item':
        await setDrawerItemSkipped(el);
        break;
      case 'drawer-check': {
        if (!S.drawer || S.drawer.savingSkip) break;
        await withBusy(el, async () => {
          const r = await api(`subs/${encodeURIComponent(S.drawer.id)}/check`, { method: 'POST', body: { includeExisting: true } });
          toastCheckResult(r);
          await refresh();
          await refreshDrawer();
          await loadQbStatus(true);
        });
        break;
      }
      case 'drawer-refresh':
        await refreshDrawer();
        break;
      case 'retry-download':
        await withBusy(el, async () => {
          const r = await api(`downloads/${encodeURIComponent(id)}/retry`, { method: 'POST', body: {} });
          if (r.ok) toast('已重新提交到 qBittorrent', 'success');
          else toast(r.record?.error || '重试失败', 'error');
          await refresh();
        });
        break;
      case 'allow-redownload':        await withBusy(el, async () => {
        try {
          await api(`downloads/${encodeURIComponent(id)}/allow-redownload`, { method: 'POST', body: {} });
          toast('已允许重新下载该条目（下次检查会重新提交）', 'success');
          await refresh();
          if (S.drawer) await refreshDrawer();
        } catch (e) {
          toast(e.message, 'error');
        }
      });
        break;
      case 'import-config': {
        const input = $('#import-file');
        if (input) input.click();
        break;
      }
      case 'clear-downloads': {
        const ok = await askConfirm({
          title: '清空下载记录',
          message: '只会清空本应用的历史记录，不会删除 qBittorrent 中的任务；清空后这些条目不再参与去重，可以重新下载。',
          confirmText: '清空记录',
          danger: true,
        });
        if (!ok) break;
        await withBusy(el, async () => {
          await api('downloads', { method: 'DELETE' });
          toast('下载记录已清空', 'success');
          await refresh();
        });
        break;
      }
      case 'confirm-yes':
        resolveConfirm(true);
        break;
      case 'confirm-no':
        resolveConfirm(false);
        break;
      default:
        break;
    }
  }

  function toastCheckResult(r) {
    if (!r) return;
    if (r.seedOnly) {
      toast(`已记录 ${r.newCount} 条现有条目；之后只处理新增条目`, 'info', '初始化完成');
    } else {
      const duplicates = r.duplicates || 0;
      const details = [
        `提交 ${r.downloaded - duplicates} 条`,
        duplicates ? `重复 ${duplicates} 条` : '',
        r.skippedCount ? `手动跳过 ${r.skippedCount} 条` : '',
        r.failed ? `失败 ${r.failed} 条` : '',
      ].filter(Boolean);
      toast(details.join('，'), r.failed ? 'warn' : 'success', '检查完成');
    }
  }

  /* ============================================================
   * 子模态：路径 / 追番
   * ============================================================ */

  function syncLock() {
    const locked = !!($('#modal-root')?.children.length || $('#drawer-root')?.children.length);
    document.body.classList.toggle('locked', locked);
    const shell = $('.shell');
    if (shell) shell.inert = !!$('#modal-root .extra-modal');
  }

  /* 弹层的历史占位记录。
     打开弹层时压一条记录，手机上按返回先关掉弹层而不是离开页面；关闭弹层
     （× / 取消 / 遮罩 / Esc / 提交成功）时把这条记录退掉，避免多出一次空返回。
     弹层最多各一层（抽屉 + 弹窗），记录数按打开次数累加，嵌套时逐层退。 */
  let layerGuards = 0;       // 历史里还压着的占位记录数
  let layerBackPending = 0;  // 正在由我们自己退掉的占位记录数
  let collapsing = false;    // 切页时批量收占位记录中，忽略中途的返回事件
  let pendingRoute = null;   // 收完占位记录后要落到哪个路由
  let suppressRoute = false; // 批量收记录期间不处理 hashchange
  let lastHash = location.hash; // 上一次渲染完成时的 hash

  function guardDepthOf(state) {
    return state && typeof state.anirssLayer === 'number' ? state.anirssLayer : 0;
  }

  function pushLayerGuard() {
    history.pushState({ ...(history.state || {}), anirssLayer: guardDepthOf(history.state) + 1 }, '', location.href);
    layerGuards += 1;
  }

  function dropLayerGuard() {
    if (layerGuards <= 0) return;
    layerBackPending += 1;
    history.back();
  }

  // 切页时弹层还开着：先把占位记录一起收掉，再落到新路由。
  // 否则退回占位记录会带回旧 hash，把刚切走的页面又拉回来。
  function collapseLayerGuards(steps) {
    if (steps <= 0) return false;
    collapsing = true;
    suppressRoute = true;
    layerGuards = 0;
    history.go(-steps);
    return true;
  }

  function finishCollapse() {
    collapsing = false;
    suppressRoute = false;
    const target = pendingRoute;
    pendingRoute = null;
    if (!target) return;
    history.replaceState(null, '', target);
    onRoute();
  }

  function onPopState() {
    if (collapsing) {
      // 还在占位记录上就继续退，直到落回真正的路由记录
      const depth = guardDepthOf(history.state);
      if (depth > 0) { history.go(-depth); return; }
      finishCollapse();
      return;
    }
    // 自己关弹层时退的那条记录，不能拿来再关一次
    if (layerBackPending > 0) {
      layerBackPending -= 1;
      layerGuards = Math.max(0, layerGuards - 1);
      return;
    }
    // 直接改 hash（外部跳转、手输地址）也会触发 popstate，路由交给 hashchange 处理；
    // 只有 hash 没变的返回才是「退到弹层之前的状态」，这时才关弹层
    if (location.hash !== lastHash) return;
    const modalRoot = $('#modal-root');
    if (modalRoot && modalRoot.children.length) {
      layerGuards = Math.max(0, layerGuards - 1);
      // 确认框 / 输入框：按返回等于取消，要把挂起的 Promise 结掉，
      // 否则调用方一直等着，按钮会停在忙碌态
      const confirm = S.confirmResolve;
      S.confirmResolve = null;
      closeModal({ skipGuard: true });
      if (confirm) confirm(false);
      return;
    }
    const drawerRoot = $('#drawer-root');
    if (drawerRoot && drawerRoot.children.length) {
      layerGuards = Math.max(0, layerGuards - 1);
      closeDrawer({ skipGuard: true });
      return;
    }
    // 没有弹层：就是普通的页面返回，交给浏览器
  }

  function openModal(html, type, opts) {
    const root = $('#modal-root');
    if (!root) return;
    const isRefresh = !!root.firstElementChild && S.modal?.type === type;
    // 同一 tick 里「关旧弹窗、开新弹窗」的替换（如搜索结果选字幕组进表单）：
    // 旧弹窗的占位记录还压在历史里，复用它，不再压新记录。
    // 否则先 close 再 open 会触发一次排队的 history.back()，它的目标在调用瞬间
    // 就锁定为路由条目，会把刚压的新占位记录一起跨过并截断，新弹窗就没了返回保护。
    if (opts && opts.reuseGuard) {
      if (layerGuards <= 0) pushLayerGuard();
    } else if (!root.children.length) {
      pushLayerGuard();
    }
    S.modal = { type: type || 'modal', returnFocus: opts?.returnFocus };
    S.modalEdited = false;
    S.modalOpenedAt = Date.now();
    root.innerHTML = html;
    const layer = root.firstElementChild;
    if (isRefresh) layer?.classList.add('layer-present');
    syncLock();
    setTimeout(() => {
      if (root.firstElementChild !== layer || layer?.contains(document.activeElement)) return;
      const focus = root.querySelector('input:not([type=checkbox]), textarea');
      if (focus) focus.focus();
    }, 40);
    return layer;
  }

  function removeLayer(root, animate) {
    const layer = root?.firstElementChild;
    if (!layer) return false;
    if (!animate || reducedMotion.matches || !layer.animate) {
      layer.remove();
      return true;
    }
    const panel = layer.firstElementChild;
    const current = getComputedStyle(layer);
    const duration = Number.parseFloat(current.getPropertyValue('--motion-exit'));
    const opacity = current.opacity;
    const transform = panel ? getComputedStyle(panel).transform : 'none';
    layer.inert = true;
    layer.setAttribute('aria-hidden', 'true');
    // 视觉退出保留原滚动位置，弹层状态和历史记录在同一帧结束。
    layer.removeAttribute('data-backdrop');
    $$('[id], [data-action], [data-field]', layer).forEach((element) => {
      element.removeAttribute('id');
      element.removeAttribute('data-action');
      element.removeAttribute('data-field');
    });
    layer.classList.add('layer-leaving');
    $('#motion-root').append(layer);
    const options = { duration, easing: 'ease-in', fill: 'forwards' };
    const fade = layer.animate([{ opacity }, { opacity: 0 }], options);
    if (panel) {
      const exit = panel.classList.contains('drawer') ? 'translateX(36px)' : 'translateY(9px) scale(0.985)';
      panel.animate([{ transform }, { transform: exit }], options);
    }
    fade.finished.then(() => layer.remove(), () => layer.remove());
    return true;
  }

  function closeModal(opts) {
    const returnFocus = S.modal?.returnFocus;
    if (S.modal?.type === 'extra-compose' && S.modalEdited && !opts?.discardExtraDraft) {
      const form = $('#extra-form');
      if (form) S.extraDraft = captureViewDraft(form);
    }
    const wasOpen = removeLayer($('#modal-root'), opts?.animate !== false);
    S.modal = null;
    S.modalEdited = false;
    S.modalDirty = false;
    // 关窗后不再关心进行中的搜索：序号推高，回来的响应会被丢弃
    S.searchSeq++;
    S.searchLoading = false;
    S.searchPending = false;
    syncLock();
    if (wasOpen && !(opts && opts.skipGuard)) dropLayerGuard();
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    if (wasOpen) showUpdateReminder();
  }

  function closeDrawer(opts) {
    const wasOpen = removeLayer($('#drawer-root'), opts?.animate !== false);
    S.drawer = null;
    syncLock();
    if (wasOpen && !(opts && opts.skipGuard)) dropLayerGuard();
  }

  function closeLayers() {
    if (S.confirmResolve) {
      S.confirmResolve(false);
      S.confirmResolve = null;
    }
    closeModal({ animate: false });
    closeDrawer({ animate: false });
  }

  function askConfirm(opts) {
    return new Promise((resolve) => {
      S.confirmResolve = resolve;
      S.modalEdited = false;
      S.modalOpenedAt = Date.now();
      const root = $('#modal-root');
      if (!root) return resolve(false);
      if (!root.children.length) pushLayerGuard();
      root.innerHTML = `
        <div class="modal-backdrop" data-backdrop="modal">
          <div class="modal sm" role="dialog" aria-modal="true">
            <div class="modal-head">
              <div>
                <div class="modal-title">${esc(opts.title || '确认操作')}</div>
                <div class="modal-sub">${esc(opts.message || '')}</div>
              </div>
              <button class="icon-btn modal-close" data-action="confirm-no">${icon('x')}</button>
            </div>
            <div class="modal-foot">
              <button class="btn" data-action="confirm-no">取消</button>
              <button class="btn ${opts.danger ? 'btn-danger' : 'btn-primary'}" data-action="confirm-yes">${esc(opts.confirmText || '确认')}</button>
            </div>
          </div>
        </div>`;
      syncLock();
      setTimeout(() => root.querySelector('[data-action="confirm-yes"]')?.focus(), 40);
    });
  }

  function resolveConfirm(value) {
    const fn = S.confirmResolve;
    S.confirmResolve = null;
    closeModal();
    if (fn) fn(value);
  }

  /** 多字段弹窗：返回 { key: value }，取消返回 false */
  function askForm(opts) {
    return new Promise((resolve) => {
      S.confirmResolve = resolve;
      const root = $('#modal-root');
      if (!root) return resolve(false);
      if (!root.children.length) pushLayerGuard();
      const fields = Array.isArray(opts.fields) ? opts.fields : [];
      const readValues = (root) => {
        const values = {};
        $$('[data-field]', root).forEach((el) => {
          if (el.type === 'checkbox') values[el.dataset.field] = !!el.checked;
          else values[el.dataset.field] = el.value.trim();
        });
        return values;
      };
      const html = fields.map((f, i) => {
        const id = `ask-field-${i}`;
        if (f.type === 'check') {
          return `
          <div class="field">
            <label class="check"><input type="checkbox" id="${id}" data-field="${esc(f.key)}" ${f.value ? 'checked' : ''}><span><strong>${esc(f.label || '')}</strong>${f.hint ? `<span class="check-hint">${esc(f.hint)}</span>` : ''}</span></label>
          </div>`;
        }
        const type = f.type === 'number' ? 'number' : 'text';
        return `
          <div class="field">
            <label class="field-label" for="${id}">${esc(f.label || '')}</label>
            <input class="input${f.mono === false ? '' : ' mono'}" id="${id}" data-field="${esc(f.key)}" type="${type}"
              value="${esc(f.value == null ? '' : f.value)}" placeholder="${esc(f.placeholder || '')}"
              ${type === 'number' ? 'min="-999" max="999" step="1"' : ''} spellcheck="false">
            ${f.hint ? `<div class="field-hint">${esc(f.hint)}</div>` : ''}
          </div>`;
      });
      const mainFields = html.filter((_, i) => !fields[i].advanced).join('');
      const advancedFields = opts.advanced ? `
        <details class="extra-disclosure">
          <summary>${esc(opts.advanced)} ${icon('chevron-down', 16)}</summary>
          <div class="extra-disclosure-body form">${html.filter((_, i) => fields[i].advanced).join('')}</div>
        </details>` : '';
      root.innerHTML = `
        <div class="modal-backdrop" data-backdrop="modal">
          <div class="modal sm" role="dialog" aria-modal="true">
            <div class="modal-head">
              <div>
                <div class="modal-title">${esc(opts.title || '编辑')}</div>
                <div class="modal-sub">${esc(opts.message || '')}</div>
              </div>
              <button class="icon-btn modal-close" type="button" data-action="ask-no">${icon('x')}</button>
            </div>
            <div class="modal-body"><div class="form" id="ask-form">${mainFields}${advancedFields}</div></div>
            <div class="modal-foot">
              <button class="btn" type="button" data-action="ask-no">取消</button>
              <button class="btn btn-primary" type="button" data-action="ask-yes">${esc(opts.confirmText || '保存')}</button>
            </div>
          </div>
        </div>`;
      syncLock();
      setTimeout(() => {
        const first = $('[data-field]:not([type=checkbox])', root);
        if (first) {
          first.focus();
          first.select();
        }
        $$('[data-field]', root).forEach((el) => {
          el.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            resolveConfirm(readValues(root));
          });
        });
      }, 40);
    });
  }

  function openPathModal(prefill, id) {
    const d = S.data;
    const path = id ? d.paths.find((p) => p.id === id) : null;
    const value = path || prefill || {};
    const suggestedRoot = value.root || value.path || '';
    const used = path?.root ? d.subs.filter((s) => s.libraryId === path.id).length : 0;
    openModal(`
      <div class="modal-backdrop" data-backdrop="modal">
        <form class="modal sm" id="path-form" data-id="${path ? esc(path.id) : ''}">
          <div class="modal-head">
            <div>
              <div class="modal-title">${path ? '编辑媒体库预设' : '新增媒体库'}</div>
            </div>
            <button class="icon-btn modal-close" type="button" data-action="close-modal">${icon('x')}</button>
          </div>
          <div class="modal-body">
            <div class="form">
              <div class="field">
                <label class="field-label" for="path-name">名称 <span class="req">*</span></label>
                <input class="input" id="path-name" value="${esc(value.name || '')}" placeholder="例如 动画" maxlength="60">
              </div>
              <label class="media-field"><span>目录 <span class="req">*</span></span><input class="input mono" id="path-root" value="${esc(suggestedRoot)}" placeholder="/vol1/media/动画" spellcheck="false"></label>
              <label class="media-field"><span>存放布局</span><input class="input mono" id="path-layout" value="${esc(value.layout ?? '${series}/Season ${season}')}" spellcheck="false"><small>相对于目录的路径。留空时直接使用上方目录。</small></label>
              <div class="btn-row"><button type="button" class="btn btn-sm" data-action="insert-library-variable" data-value="${'${series}'}">插入系列目录名</button><button type="button" class="btn btn-sm" data-action="insert-library-variable" data-value="${'${season}'}">插入季号</button></div>
              ${used ? `<div class="field-hint">有 ${used} 个追番引用此预设，修改会用于之后提交的下载。</div>` : ''}
            </div>
          </div>
          <div class="modal-foot">
            <button class="btn" type="button" data-action="close-modal">取消</button>
            <button class="btn btn-primary" type="submit">${path ? '保存修改' : '添加预设'}</button>
          </div>
        </form>
      </div>`, 'path');
  }

  function subFormHTML(v, mode, isEdit) {
    const d = S.data;
    const bases = d.bases;
    const paths = d.paths;
    const base = bases.find((b) => b.id === v.baseId) || bases[0] || null;
    const pathPresetOptions = `<option value="">自定义 / qBittorrent 默认</option>${libraryOptions(paths, v.libraryId)}`;
    return `
      <div class="modal-backdrop" data-backdrop="modal">
        <form class="modal lg" id="sub-form" data-id="${isEdit ? esc(v.id) : ''}" data-mode="${mode}">
          <div class="modal-head">
            <div>
              <div class="modal-title">${isEdit ? '编辑追番' : '新增追番'}</div>
              <div class="modal-sub">${isEdit ? '修改地址后首次检查只记录现有条目，不会批量补下历史内容' : '创建时默认只记录现有条目，之后自动下载新增匹配项'}</div>
            </div>
            <button class="icon-btn modal-close" type="button" data-action="close-modal">${icon('x')}</button>
          </div>
          <div class="modal-body">
            <div class="form">
              <div class="form-grid">
                <div class="field full">
                  <label class="field-label" for="f-name">追番名称 <span class="req">*</span></label>
                  <input class="input" id="f-name" value="${esc(v.name)}" placeholder="填写追番地址后自动获取，也可以自己改" maxlength="80">
                  <div class="field-hint" id="f-name-hint"></div>
                </div>

                <div class="field full">
                  <div class="field-label">追番地址</div>
                  <div class="seg">
                    <button class="seg-btn ${mode === 'base' ? 'active' : ''}" type="button" data-action="sub-mode" data-mode="base">站点 + 追番路径</button>
                    <button class="seg-btn ${mode === 'full' ? 'active' : ''}" type="button" data-action="sub-mode" data-mode="full">完整 URL</button>
                  </div>
                </div>

                <div class="field full sub-pane ${mode === 'base' ? '' : 'hidden'}" data-pane="base">
                  <div class="form-grid" style="gap:12px">
                    <div class="field">
                      <label class="field-label" for="f-base">站点</label>
                      <select class="select" id="f-base">
                        ${bases.length ? bases.map((b) => `<option value="${esc(b.id)}" ${base && b.id === base.id ? 'selected' : ''}>${esc(b.name)} — ${esc(hostOf(b.url))}</option>`).join('') : '<option value="">（没有可用站点）</option>'}
                      </select>
                      <div class="field-hint" id="base-hint">${base ? esc(base.url) : '请选择站点'}</div>
                    </div>
                    <div class="field">
                      <label class="field-label" for="f-path">追番路径 <span class="req">*</span></label>
                      <input class="input mono" id="f-path" value="${esc(v.path || '')}" placeholder="RSS/Bangumi?bangumiId=3870&subgroupid=203" spellcheck="false">
                    </div>
                  </div>
                </div>

                <div class="field full sub-pane ${mode === 'full' ? '' : 'hidden'}" data-pane="full">
                  <label class="field-label" for="f-url">完整 RSS / Atom 地址</label>
                  <input class="input mono" id="f-url" value="${esc(v.url || '')}" placeholder="https://mikanime.tv/RSS/Bangumi?bangumiId=3870&subgroupid=203" spellcheck="false">
                </div>

                <div class="field full">
                  <div class="url-preview" id="url-preview"><span class="label">最终地址</span><code></code></div>
                </div>

                <div class="field">
                  <label class="field-label">包含正则 <span class="tip">每行一条，留空 = 全收</span></label>
                  <textarea class="textarea" id="f-include" placeholder="1080p&#10;简日|繁日" spellcheck="false">${esc(v.include)}</textarea>
                  <div class="field-hint">任意一条命中即匹配。</div>
                </div>
                <div class="field">
                  <label class="field-label">排除正则 <span class="tip">每行一条</span></label>
                  <textarea class="textarea" id="f-exclude" placeholder="合集&#10;SP|OVA" spellcheck="false">${esc(v.exclude)}</textarea>
                  <div class="field-hint">任意一条命中即跳过，优先级高于包含。</div>
                </div>
                <div class="field full">
                  <div class="regex-suggest">
                    <div class="regex-suggest-row">
                      <span class="regex-suggest-label">常用包含</span>
                      <div class="regex-chips">
                        ${[
    ['1080p', '1080p'],
    ['720p', '720p'],
    ['简日|繁日', '简日|繁日'],
    ['简体|繁体', '简体|繁体'],
    ['Baha|WEB-DL', 'Baha|WEB-DL'],
    ['\\d{1,3}', '\\d{1,3}'],
  ].map(([label, value]) => `<button type="button" class="regex-chip" data-action="insert-regex" data-target="include" data-value="${esc(value)}">${esc(label)}</button>`).join('')}
                      </div>
                    </div>
                    <div class="regex-suggest-row">
                      <span class="regex-suggest-label">常用排除</span>
                      <div class="regex-chips">
                        ${[
    ['合集|SP|OVA', '合集|SP|OVA'],
    ['预告|PV', '预告|PV'],
    ['NCOP|NCED', 'NCOP|NCED'],
    ['\\d{1,3}-\\d{1,3}', '\\d{1,3}-\\d{1,3}'],
  ].map(([label, value]) => `<button type="button" class="regex-chip" data-action="insert-regex" data-target="exclude" data-value="${esc(value)}">${esc(label)}</button>`).join('')}
                      </div>
                    </div>
                  </div>
                  <label class="check" style="margin-top:2px"><input type="checkbox" id="f-ignorecase" ${v.ignoreCase ? 'checked' : ''}><span><strong>忽略大小写</strong><span class="check-hint">正则默认带 i 标志</span></span></label>
                  <div class="field-error" id="regex-error"></div>
                </div>

                <div class="field full"><div class="divider" style="margin:0"></div></div>

                <div class="field full">
                  <label class="field-label" for="f-savepath">下载目录</label>
                  <div class="input-group">
                    <select class="select path-preset-select" id="f-path-preset" aria-label="媒体库预设">${pathPresetOptions}</select>
                    <input class="input mono" id="f-savepath" value="${esc(v.savePath || '')}" placeholder="留空 = qBittorrent 默认路径" spellcheck="false">
                  </div>
                  <div class="media-fields" id="sub-library-options" hidden>
                    <label class="media-field" id="sub-series-field" hidden><span>系列目录名</span><input class="input" id="sub-series" list="sub-series-options" value="${esc(v.seriesName || '')}" placeholder="留空使用追番名称" maxlength="160"></label>
                    <datalist id="sub-series-options">${seriesOptions(S.data)}</datalist>
                    <label class="media-field" id="sub-library-season-field" hidden><span>季号</span><input class="input" id="sub-library-season" type="number" min="1" max="999" step="1" value="${esc(v.librarySeason || '')}"></label>
                  </div>
                  <div class="library-path-preview" id="sub-library-preview" aria-live="polite"></div>
                </div>
                <div class="field">
                  <label class="field-label" for="f-category">分类</label>
                  <input class="input" id="f-category" value="${esc(v.category || '')}" placeholder="例如：anime" maxlength="80">
                </div>
                <div class="field">
                  <label class="field-label" for="f-tags">标签 <span class="tip">逗号分隔</span></label>
                  <input class="input" id="f-tags" value="${esc(v.tags || '')}" placeholder="rss,1080p" maxlength="120">
                </div>
                <div class="field">
                  <label class="field-label" for="f-interval">检查间隔（分钟）</label>
                  <input class="input" id="f-interval" type="number" min="1" max="1440" value="${Number(v.intervalMin) || 10}">
                </div>
                <div class="field">
                  <label class="field-label" for="f-max">单次最多提交 <span class="tip">防止刷屏</span></label>
                  <input class="input" id="f-max" type="number" min="1" max="50" value="${Number(v.maxPerCheck) || 5}">
                </div>

                <div class="field full">
                  <label class="check"><input type="checkbox" id="f-enabled" ${v.enabled ? 'checked' : ''}><span><strong>启用自动检查</strong><span class="check-hint">应用运行期间按间隔自动拉取并下载新增匹配条目</span></span></label>
                  ${isEdit ? `
                    <label class="check" style="margin-top:8px"><input type="checkbox" id="f-reset"><span><strong>清空已见记录</strong><span class="check-hint">下次检查会把历史条目重新当作新条目；历史下载记录也不再参与去重，方便在 qB 里删掉任务后重新下载</span></span></label>` : `
                    <label class="check" style="margin-top:8px"><input type="checkbox" id="f-existing"><span><strong>立即下载当前匹配的现有条目</strong><span class="check-hint">不勾选则只记录现有条目，以后只下载新增内容</span></span></label>`}
                </div>
              </div>

              <div class="preview-box" id="sub-preview-result">
                <div class="preview-empty">填写地址和正则后，可先「预览匹配」确认效果；预览不会产生下载。</div>
              </div>
            </div>
          </div>
          <div class="modal-foot">
            <div class="foot-left"><button class="btn btn-ghost btn-sm" type="button" data-action="fill-example">${icon('zap')}填入 Mikan 示例</button></div>
            <button class="btn" type="button" data-action="close-modal">取消</button>
            <button class="btn" type="button" data-action="preview-form">${icon('eye')}预览匹配</button>
            <button class="btn btn-primary" type="submit">${isEdit ? '保存修改' : '创建追番'}</button>
          </div>
        </form>
      </div>`;
  }

  function openSubModal(id, options) {
    const d = S.data;
    if (!d) return;
    const sub = id ? d.subs.find((s) => s.id === id) : null;
    const opts = options || {};
    const prefill = opts.prefill || null;
    const draft = opts.draft || null;
    let baseId = sub ? sub.baseId : (prefill && prefill.baseId ? prefill.baseId : (d.bases[0] ? d.bases[0].id : ''));
    if (baseId && !d.bases.some((b) => b.id === baseId)) baseId = '';
    const values = sub ? { ...sub, seriesName: sub.seriesName || sub.name } : {
      name: (prefill && prefill.name) || '',
      baseId,
      path: (prefill && prefill.path) || '',
      url: '',
      include: '',
      exclude: '',
      ignoreCase: true,
      savePath: '',
      libraryId: defaultDownloadId(d.paths),
      librarySeason: 1,
      category: '',
      tags: '',
      intervalMin: 10,
      maxPerCheck: 5,
      enabled: true,
    };
    if (draft) Object.assign(values, draft.values || {});
    if (opts.example && !values.name) values.name = 'Mikan 示例追番';
    let mode = sub
      ? (sub.baseId && d.bases.some((b) => b.id === sub.baseId) ? 'base' : 'full')
      : (baseId ? 'base' : 'full');
    if (draft && (draft.mode === 'base' || draft.mode === 'full')) mode = draft.mode;
    if (mode === 'base' && !d.bases.length) mode = 'full';
    S.nameTouched = draft ? !!draft.nameTouched : (!!sub && !prefill);
    S.nameToken = (S.nameToken || 0) + 1;
    S.lastResolveUrl = '';
    S.modalDirty = !!draft;
    clearTimeout(S.nameTimer);
    openModal(subFormHTML(values, mode, !!sub), 'sub', { reuseGuard: !!opts.reuseGuard });
    if (draft && S.nameTouched) setNameHint('使用自定义名称');
    updateSubUrlPreview();
    if (opts.example) fillSubExample(true);
    updateLibraryPreview($('#sub-form'));
  }

  function setSubMode(mode) {
    const form = $('#sub-form');
    if (!form) return;
    form.dataset.mode = mode;
    $$('.seg-btn', form).forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    $$('.sub-pane', form).forEach((pane) => pane.classList.toggle('hidden', pane.dataset.pane !== mode));
    if (mode === 'full') {
      const urlInput = $('#f-url', form);
      const pathInput = $('#f-path', form);
      const baseSelect = $('#f-base', form);
      if (urlInput && !urlInput.value.trim()) {
        const base = S.data.bases.find((b) => b.id === (baseSelect ? baseSelect.value : ''));
        urlInput.value = composeClientUrl(base ? base.url : '', pathInput ? pathInput.value : '');
      }
    }
    updateSubUrlPreview();
  }

  function updateSubUrlPreview() {
    const form = $('#sub-form');
    if (!form) return;
    const box = $('#url-preview', form);
    if (!box) return;
    const code = box.querySelector('code');
    const mode = form.dataset.mode || 'base';
    let url = '';
    if (mode === 'base') {
      const baseSelect = $('#f-base', form);
      const base = S.data.bases.find((b) => b.id === (baseSelect ? baseSelect.value : ''));
      const path = $('#f-path', form)?.value.trim() || '';
      url = composeClientUrl(base ? base.url : '', path);
      const hint = $('#base-hint', form);
      if (hint) hint.textContent = base ? base.url : '请选择站点';
    } else {
      url = $('#f-url', form)?.value.trim() || '';
    }
    if (code) code.textContent = url || '（尚未填写）';
    box.classList.toggle('invalid', !!url && !isHttp(url));
    scheduleResolveName();
  }

  function currentSubFormUrl() {
    const form = $('#sub-form');
    if (!form) return '';
    const mode = form.dataset.mode || 'base';
    if (mode === 'full') return $('#f-url', form)?.value.trim() || '';
    const baseId = $('#f-base', form)?.value || '';
    const base = S.data.bases.find((b) => b.id === baseId);
    const path = $('#f-path', form)?.value.trim() || '';
    return composeClientUrl(base ? base.url : '', path);
  }

  function setNameHint(text, kind) {
    const el = $('#f-name-hint');
    if (!el) return;
    el.textContent = text;
    el.className = `field-hint${kind ? ` hint-${kind}` : ''}`;
  }

  function scheduleResolveName() {
    clearTimeout(S.nameTimer);
    if (!S.modal || S.modal.type !== 'sub' || S.nameTouched) return;
    const url = currentSubFormUrl();
    if (!url || !isHttp(url)) {
      setNameHint('');
      return;
    }
    let parsed = null;
    try { parsed = new URL(url); } catch { /* ignore */ }
    if (parsed && (parsed.pathname === '/' || parsed.pathname === '') && !parsed.search) {
      setNameHint('');
      return;
    }
    if (S.lastResolveUrl === url) return;
    S.lastResolveUrl = url;
    setNameHint('正在从追番地址获取名称…', 'loading');
    S.nameTimer = setTimeout(() => resolveSubName(url), 550);
  }

  async function resolveSubName(url) {
    if (S.nameTouched) return;
    const token = ++S.nameToken;
    try {
      const r = await api('resolve', { method: 'POST', body: { url } });
      if (token !== S.nameToken || S.nameTouched) return;
      const input = $('#f-name');
      if (input && r.name) input.value = r.name;
      updateLibraryPreview($('#sub-form'));
      setNameHint(r.name ? `已从追番地址获取：${r.name}` : '没有获取到名称，请手动填写', r.name ? 'ok' : 'warn');
    } catch (e) {
      if (token !== S.nameToken) return;
      setNameHint(`自动获取名称失败：${e.message}`, 'warn');
    }
  }

  function validateSubRegex() {
    const form = $('#sub-form');
    if (!form) return '';
    const include = $('#f-include', form)?.value || '';
    const exclude = $('#f-exclude', form)?.value || '';
    const err = regexErrorOf(include) || regexErrorOf(exclude);
    const box = $('#regex-error', form);
    if (box) box.textContent = err;
    return err;
  }

  function collectSubForm() {
    const form = $('#sub-form');
    if (!form) throw new Error('表单不存在');
    const mode = form.dataset.mode || 'base';
    const name = $('#f-name', form).value.trim();
    if (!name) throw new Error('请填写追番名称');
    const regexErr = validateSubRegex();
    if (regexErr) throw new Error(regexErr);

    const savePath = substituteNameInPath($('#f-savepath', form).value.trim(), name);

    const payload = {
      name,
      include: $('#f-include', form).value,
      exclude: $('#f-exclude', form).value,
      ignoreCase: $('#f-ignorecase', form).checked,
      savePath,
      libraryId: selectedLibrary($('#f-path-preset', form)?.value)?.id || '',
      librarySeason: $('#sub-library-season', form)?.value || '',
      seriesName: $('#sub-series', form).value.trim(),
      category: $('#f-category', form).value.trim(),
      tags: $('#f-tags', form).value.trim(),
      intervalMin: Number($('#f-interval', form).value) || 10,
      maxPerCheck: Number($('#f-max', form).value) || 5,
      enabled: $('#f-enabled', form).checked,
    };

    if (mode === 'base') {
      const baseId = $('#f-base', form).value;
      const path = $('#f-path', form).value.trim();
      if (!baseId) throw new Error('请选择站点');
      if (!path) throw new Error('请填写追番路径');
      payload.baseId = baseId;
      payload.path = path;
      payload.url = '';
    } else {
      const url = $('#f-url', form).value.trim();
      if (!url) throw new Error('请填写完整 RSS 地址');
      if (!isHttp(url)) throw new Error('RSS 地址必须是 http / https 链接');
      payload.url = url;
      payload.baseId = '';
      payload.path = '';
    }

    if (!payload.ignoreCase) payload.ignoreCase = false;
    payload.downloadExisting = !!(form.querySelector('#f-existing')?.checked);
    payload.resetSeen = !!(form.querySelector('#f-reset')?.checked);
    return payload;
  }

  function fillSubExample(silent) {
    const form = $('#sub-form');
    if (!form) return;
    const nameInput = $('#f-name', form);
    const mikan = S.data.bases.find((b) => /mikan/i.test(b.name) || /mikan/i.test(b.url));
    const examplePath = 'RSS/Bangumi?bangumiId=3870&subgroupid=203';
    if (!nameInput.value.trim()) {
      nameInput.value = '';
      S.nameTouched = false;
    }
    if (mikan) {
      setSubMode('base');
      const baseSelect = $('#f-base', form);
      if (baseSelect) baseSelect.value = mikan.id;
      const pathInput = $('#f-path', form);
      if (pathInput) pathInput.value = examplePath;
    } else {
      setSubMode('full');
      const urlInput = $('#f-url', form);
      if (urlInput) urlInput.value = `https://mikanime.tv/${examplePath}`;
      if (!silent) toast('没有 Mikan 站点，已填入完整地址', 'info');
    }
    const include = $('#f-include', form);
    if (include && !include.value.trim()) include.value = '1080p';
    const exclude = $('#f-exclude', form);
    if (exclude && !exclude.value.trim()) exclude.value = '合集|SP';
    updateSubUrlPreview();
    validateSubRegex();
    if (!silent) toast('已填入示例，可继续修改后预览或保存', 'info');
  }

  async function previewSubForm(btn) {
    await withBusy(btn, async () => {
      let payload;
      try { payload = collectSubForm(); } catch (e) { toast(e.message, 'error'); return; }
      const box = $('#sub-preview-result');
      if (box) box.innerHTML = '<div class="preview-empty"><span class="spinner" style="display:inline-block;vertical-align:-2px"></span> 正在拉取 RSS…</div>';
      try {
        const data = await api('preview', { method: 'POST', body: payload });
        if (box) {
          box.innerHTML = previewResultHTML(data);
          box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      } catch (e) {
        if (box) {
          box.innerHTML = `<div class="preview-empty" style="color:var(--red)">${esc(e.message)}</div>`;
          box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        toast(e.message, 'error');
      }
    });
  }

  function previewResultHTML(data) {
    const items = (data.items || []).slice(0, 10);
    return `
      <div class="preview-head">
        <strong>${esc(data.feedTitle || 'RSS')}</strong>
        <small>${data.total} 条 · 匹配 ${data.matched} 条${data.truncated ? ' · 仅显示前 150 条' : ''}</small>
      </div>
      <div class="preview-list">
        ${items.length ? items.map((it) => `
          <div class="preview-row">
            <span class="badge ${it.matched ? 'green' : it.reason === 'exclude' ? 'red' : 'gray'}">${it.matched ? '匹配' : it.reason === 'exclude' ? '排除' : it.reason === 'include' ? '未命中' : '跳过'}</span>
            <div class="preview-title">${esc(it.title)}<small>${it.pubDate ? fmtDate(it.pubDate) : '无日期'}${it.size ? ` · ${fmtBytes(it.size)}` : ''}${it.downloadable ? '' : ' · 无种子链接'}</small></div>
          </div>`).join('') : '<div class="preview-empty">该 RSS 没有条目</div>'}
      </div>
      ${data.total > items.length ? `<div class="preview-empty">还有 ${data.total - items.length} 条未显示</div>` : ''}`;
  }

  /* ============================================================
   * 抽屉：追番预览
   * ============================================================ */

  function openDrawer(id) {
    const sub = S.data.subs.find((s) => s.id === id);
    if (!sub) return;
    const root = $('#drawer-root');
    if (root && !root.children.length) pushLayerGuard();
    S.drawer = { id, sub, loading: true, data: null, error: '' };
    renderDrawer();
    loadDrawer();
  }

  async function loadDrawer() {
    if (!S.drawer) return;
    const current = S.drawer;
    try {
      const data = await api(`subs/${encodeURIComponent(current.id)}/preview`, { method: 'POST', body: {} });
      if (S.drawer !== current) return;
      S.drawer.data = data;
      S.drawer.sub = data.sub || S.drawer.sub;
      S.drawer.loading = false;
      S.drawer.error = '';
    } catch (e) {
      if (S.drawer !== current) return;
      S.drawer.loading = false;
      S.drawer.error = e.message;
    }
    renderDrawer();
  }

  async function refreshDrawer() {
    if (!S.drawer) return;
    S.drawer.loading = true;
    S.drawer.error = '';
    renderDrawer();
    await loadDrawer();
  }

  function renderDrawer() {
    const root = $('#drawer-root');
    if (!root || !S.drawer) return;
    const d = S.drawer;
    const sub = d.sub || {};
    const data = d.data;
    const meta = sub.meta || {};
    const items = data ? data.items || [] : [];
    // 刷新后条目列表重建，把滚动位置带回原处（单条下载后不打断浏览）
    const drawer = root.querySelector('.drawer');
    const prevBody = drawer?.querySelector('.drawer-body');
    const bodyScroll = prevBody ? prevBody.scrollTop : 0;
    const stats = data ? `
      <div class="drawer-stats">
        <div class="drawer-stat"><strong>${data.total}</strong><small>总条目</small></div>
        <div class="drawer-stat"><strong>${data.matched}</strong><small>匹配</small></div>
        <div class="drawer-stat"><strong>${data.newCount}</strong><small>新条目</small></div>
        <div class="drawer-stat"><strong>${data.items.filter((x) => x.downloaded).length}</strong><small>已提交</small></div>
      </div>` : '';

    const content = `
          <div class="drawer-head">
            <div class="drawer-title-row">
              ${meta.hasCover ? `<img class="drawer-cover" src="${API}cover/${encodeURIComponent(sub.id)}" alt="" onerror="this.remove()">` : ''}
              <div style="flex:1;min-width:0">
                <div class="drawer-title">${esc(sub.name || '追番预览')}</div>
                <div class="drawer-sub">${esc(sub.url || '')}</div>
                ${(meta.homeUrl || meta.bgmUrl) ? `<div class="drawer-links">
                  ${meta.homeUrl ? `<a href="${esc(safeUrl(meta.homeUrl))}" target="_blank" rel="noopener">${icon('globe', 12)}番组主页</a>` : ''}
                  ${meta.bgmUrl ? `<a href="${esc(safeUrl(meta.bgmUrl))}" target="_blank" rel="noopener">${icon('external', 12)}Bangumi</a>` : ''}
                  ${meta.officialSite ? `<a href="${esc(safeUrl(meta.officialSite))}" target="_blank" rel="noopener">${icon('external', 12)}官网</a>` : ''}
                </div>` : ''}
              </div>
              <button class="icon-btn" data-action="close-drawer" title="关闭">${icon('x')}</button>
            </div>
            ${stats}
            ${data ? `<div class="small faint" style="margin-top:8px">${esc(data.feedTitle || '')} · 拉取于 ${relTime(data.fetchedAt)}${d.loading ? ' · 刷新中…' : ''}</div>` : ''}
          </div>
          <div class="drawer-body">
            ${d.loading && !data ? '<div class="qb-empty"><span class="spinner" style="display:inline-block;vertical-align:-2px"></span> 正在拉取 RSS…</div>' : ''}
            ${d.error ? `<div class="notice red">${icon('alert')}<div>${esc(d.error)}<br><button class="btn btn-sm" style="margin-top:8px" data-action="drawer-refresh">重试</button></div></div>` : ''}
            ${!d.loading && !d.error && data && items.length === 0 ? '<div class="qb-empty">RSS 中没有条目</div>' : ''}
            ${items.length ? `<div class="item-list">${items.map(feedItemHTML).join('')}</div>` : ''}
            ${data && data.truncated ? '<div class="qb-empty">仅显示前 150 条</div>' : ''}
          </div>
          <div class="drawer-foot">
            <button class="btn btn-primary" data-action="drawer-check">${icon('refresh')}立即检查并下载</button>
            <button class="btn" data-action="drawer-refresh">${icon('eye')}重新预览</button>
            <span class="spacer"></span>
            <span class="small faint">预览不产生下载</span>
          </div>`;
    if (drawer) drawer.innerHTML = content;
    else root.innerHTML = `<div class="drawer-backdrop" data-backdrop="drawer"><aside class="drawer" role="dialog" aria-modal="true">${content}</aside></div>`;
    const body = root.querySelector('.drawer-body');
    if (body && bodyScroll) body.scrollTop = bodyScroll;
    syncLock();
  }

  function feedItemHTML(it) {
    let badge;
    if (it.skipped) badge = '<span class="badge amber">已跳过</span>';
    else if (it.downloaded) badge = '<span class="badge green">已提交</span>';
    else if (it.matched && !it.downloadable) badge = '<span class="badge amber">匹配 · 无种子</span>';
    else if (it.matched) badge = '<span class="badge blue">匹配</span>';
    else if (it.reason === 'exclude') badge = '<span class="badge red">排除</span>';
    else if (it.reason === 'include') badge = '<span class="badge gray">未命中</span>';
    else badge = '<span class="badge gray">跳过</span>';
    const seen = it.seen ? '<span class="chip muted">已见</span>' : '<span class="chip green">新</span>';
    const downloadLabel = it.downloaded ? '重新下载' : '下载';
    const skipLabel = it.skipped ? '恢复下载' : '跳过此条';
    return `
      <div class="feed-item" data-key="${esc(it.key)}">
        <div class="feed-title">${it.link ? `<a href="${esc(safeUrl(it.link))}" target="_blank" rel="noopener">${esc(it.title)}</a>` : esc(it.title)}</div>
        <div class="feed-footer">
          <div class="feed-details">
            <div class="feed-meta">
              <span>${it.pubDate ? fmtDate(it.pubDate) : '无日期'}</span>
              ${it.size ? `<span>${fmtBytes(it.size)}</span>` : ''}
              ${it.torrentUrl ? `<span>${/^magnet:/i.test(it.torrentUrl) ? '磁力' : '种子'}</span>` : ''}
            </div>
            <div class="feed-badges">${it.episodeLabel ? `<span class="chip accent">${esc(it.episodeLabel)}</span>` : ''}${badge}${seen}</div>
          </div>
          ${it.downloadable ? `<div class="feed-actions" role="group" aria-label="种子操作">
            ${it.skipped ? '' : `<button class="icon-btn" type="button" data-action="download-item" data-key="${esc(it.key)}" data-force="${it.downloaded ? '1' : '0'}" aria-label="${downloadLabel}" title="${it.downloaded ? '重新下载（忽略本应用的下载记录）' : downloadLabel}">${icon(it.downloaded ? 'refresh' : 'download')}</button>`}
            <button class="icon-btn" type="button" data-action="skip-item" data-key="${esc(it.key)}" data-skipped="${it.skipped ? '1' : '0'}" aria-label="${skipLabel}" title="${skipLabel}">${icon(it.skipped ? 'undo' : 'circle-slash')}</button>
          </div>` : ''}
        </div>
      </div>`;
  }

  async function setDrawerItemSkipped(button) {
    const drawer = S.drawer;
    if (!drawer || drawer.savingSkip) return;
    const { key, skipped } = button.dataset;
    drawer.savingSkip = true;
    try {
      await withBusy(button, async () => {
        const { item } = await api(`subs/${encodeURIComponent(drawer.id)}/skip-item`, {
          method: 'PUT', body: { key, skipped: skipped !== '1' },
        });
        if (S.drawer !== drawer) return;
        const entry = drawer.data?.items.find((candidate) => candidate.key === key);
        if (!entry) return;
        drawer.data.newCount += Number(entry.seen) - Number(item.seen);
        Object.assign(entry, item);
        renderDrawer();
        $$('#drawer-root [data-action="skip-item"]').find((control) => control.dataset.key === key)?.focus({ preventScroll: true });
      });
    } finally {
      drawer.savingSkip = false;
    }
  }

  async function downloadFromDrawer(btn, key) {
    if (!S.drawer) return;
    const force = btn?.dataset?.force === '1';
    await withBusy(btn, async () => {
      try {
        const r = await api(`subs/${encodeURIComponent(S.drawer.id)}/download`, { method: 'POST', body: { key, force } });
        if (r.record?.status === 'ok') toast(force ? '已忽略下载记录，重新提交到 qBittorrent' : '已提交到 qBittorrent', 'success');
        else if (r.record?.status === 'duplicate') toast('相同地址已经提交过，已跳过', 'info');
        else toast(r.record?.error || '下载失败', 'error');
        await refresh();
        await refreshDrawer();
        await loadQbStatus(true);
      } catch (e) {
        toast(e.message, 'error');
      }
    });
  }

  /* ============================================================
   * 表单提交：连接 / 路径 / 追番
   * ============================================================ */

  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (form.id === 'auth-setup-form') {
      e.preventDefault();
      submitAuthSetup(form);
    } else if (form.id === 'auth-login-form') {
      e.preventDefault();
      submitAuthLogin(form);
    } else if (form.id === 'auth-recover-form') {
      e.preventDefault();
      submitAuthRecovery(form);
    } else if (form.id === 'auth-recovery-code-form') {
      e.preventDefault();
      submitRecoveryCode(form);
    } else if (form.id === 'auth-password-form') {
      e.preventDefault();
      submitAuthPassword(form);
    } else if (form.id === 'auth-security-form') {
      e.preventDefault();
      submitAuthSecurity(form);
    } else if (form.id === 'conn-form') {
      e.preventDefault();
      saveConnection(form);
    } else if (form.id === 'proxy-form') {
      e.preventDefault();
      saveProxySettings(form);
    } else if (form.id === 'extra-form') {
      e.preventDefault();
      submitExtras(form);
    } else if (form.id === 'hardlink-form') {
      e.preventDefault();
      saveHardlinkSettings(form);
    } else if (form.id === 'search-form') {
      e.preventDefault();
      runSearch(form);
    } else if (form.id === 'sub-form') {
      e.preventDefault();
      saveSub(form);
    } else if (form.id === 'path-form') {
      e.preventDefault();
      savePath(form);
    } else if (form.id === 'default-download-form') {
      e.preventDefault();
      const select = $('#media-default-download', form);
      withBusy(form.querySelector('button[type="submit"]'), async () => {
        select.disabled = true;
        try {
          await saveDefaultDownload(select.value);
        } finally {
          select.disabled = false;
        }
      });
    }
  });

  function readConnForm() {
    const base = $('#qb-base')?.value.trim() || '';
    const username = $('#qb-user')?.value.trim() || '';
    const password = $('#qb-pass')?.value || '';
    const skipTlsVerify = !!$('#qb-skip')?.checked;
    const clearPassword = !!$('#qb-clear')?.checked;
    if (!base) throw new Error('请填写 qBittorrent WebUI 地址');
    return { base, username, password, skipTlsVerify, clearPassword };
  }

  async function testConnection(btn) {
    await withBusy(btn, async () => {
      let form;
      try { form = readConnForm(); } catch (e) { toast(e.message, 'warn'); return; }
      const payload = {
        baseUrl: form.base,
        username: form.username,
        skipTlsVerify: form.skipTlsVerify,
      };
      if (form.password) payload.password = form.password;
      try {
        const r = await api('qb/test', { method: 'POST', body: payload });
        S.testResult = { ok: true, ...r };
        renderConnectionResult();
        toast(`连接成功：qBittorrent ${r.version || ''}`, 'success');
      } catch (e) {
        S.testResult = { ok: false, error: e.message, baseUrl: form.base };
        renderConnectionResult();
        toast(e.message, 'error');
      }
      await refresh();
      await loadQbStatus(true);
    });
  }

  async function saveConnection(form) {
    const btn = form.querySelector('button[type="submit"]');
    await withBusy(btn, async () => {
      let values;
      try { values = readConnForm(); } catch (e) { toast(e.message, 'warn'); return; }
      const payload = {
        baseUrl: values.base,
        username: values.username,
        skipTlsVerify: values.skipTlsVerify,
        clearPassword: values.clearPassword,
      };
      if (values.password) payload.password = values.password;
      const savedQb = await api('qb/config', { method: 'PUT', body: payload });
      S.formDirty = false;
      S.viewDirty = false;
      delete S.drafts.connection;
      toast(savedQb.qb && savedQb.qb.passwordCleared ? 'qBittorrent 设置已保存（目标已变更，已清除旧密码）' : 'qBittorrent 设置已保存', 'success');
      try {
        const r = await api('qb/test', {
          method: 'POST',
          body: { baseUrl: values.base, username: values.username, skipTlsVerify: values.skipTlsVerify },
        });
        S.testResult = { ok: true, ...r };
        toast(`连接验证成功：${r.version || 'qBittorrent'}`, 'success');
      } catch (e) {
        S.testResult = { ok: false, error: e.message, baseUrl: values.base };
        toast(`设置已保存，但连接测试失败：${e.message}`, 'warn');
      }
      await refresh();
      await loadQbStatus(true);
    });
  }

  async function saveDefaultDownload(libraryId) {
    const saved = await api('paths/default-download', { method: 'PUT', body: { libraryId } });
    for (const preset of S.data.paths) preset.isDefault = preset.id === saved.libraryId;
    toast(saved.libraryId ? '默认下载目录已保存' : '已恢复使用 qBittorrent 默认目录', 'success');
    await refresh();
  }

  async function savePath(form) {
    const btn = form.querySelector('button[type="submit"]');
    await withBusy(btn, async () => {
      const id = form.dataset.id || '';
      const name = $('#path-name', form).value.trim();
      const root = $('#path-root', form).value.trim();
      if (!name) throw new Error('请填写名称');
      if (!root) throw new Error('请填写目录');
      const body = { name, root, layout: $('#path-layout', form).value.trim() };
      if (id) {
        await api(`paths/${encodeURIComponent(id)}`, { method: 'PUT', body });
        toast('媒体库预设已保存', 'success');
      } else {
        await api('paths', { method: 'POST', body });
        toast('媒体库预设已添加', 'success');
      }
      closeModal();
      await refresh();
    });
  }

  async function saveSub(form) {
    const btn = form.querySelector('button[type="submit"]');
    await withBusy(btn, async () => {
      let payload;
      try { payload = collectSubForm(); } catch (e) { toast(e.message, 'warn'); return; }
      const id = form.dataset.id || '';
      try {
        if (id) {
          await api(`subs/${encodeURIComponent(id)}`, { method: 'PUT', body: payload });
          toast(payload.resetSeen ? '追番已保存，已清空已见并允许重新下载历史条目' : '追番已保存', 'success');
        } else {
          const r = await api('subs', { method: 'POST', body: payload });
          if (r.warning) {
            toast(`追番已创建，但首次检查失败：${r.warning}`, 'warn', '需要关注');
          } else if (r.check) {
            toastCheckResult(r.check);
          } else {
            toast('追番已创建', 'success');
          }
        }
        delete S.drafts.subs;
        S.viewDirty = false;
        S.subModalDraft = null;
        closeModal();
        await refresh();
        await loadQbStatus(true);
      } catch (e) {
        toast(e.message, 'error');
      }
    });
  }

  /* ============================================================
   * 表单联动 / 快捷键 / 初始化
   * ============================================================ */

  // #view 里只要有过输入，就说明有没提交的草稿：重绘时要暂存/还原
  ['input', 'change'].forEach((type) => {
    document.addEventListener(type, (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      if (S.view !== 'media-library' && t.closest('#view')) S.viewDirty = true;
      if (t.closest('#sub-form')) S.modalDirty = true;
      // 弹窗里只要动过输入：点遮罩不再直接关掉，避免误触丢内容
      if (t.closest('#modal-root')) S.modalEdited = true;
    }, true);
  });

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.closest('#conn-form')) S.formDirty = true;
    if (t.closest('#proxy-form')) S.formDirty = true;
    if (t.closest('#auth-password-form') || t.closest('#auth-security-form')) S.formDirty = true;
    if (t.id === 'f-base' || t.id === 'f-path' || t.id === 'f-url') updateSubUrlPreview();
    if (t.id === 'f-name') {
      // 名称提示只属于追番表单，补番页有同 id 的输入框
      if (t.closest('#sub-form')) {
        S.nameTouched = !!t.value.trim();
        S.nameToken++;
        clearTimeout(S.nameTimer);
        setNameHint('');
      }
      if (t.closest('#extra-form')) updateHardlinkPreview();
      if (t.closest('#sub-form')) updateLibraryPreview(t.closest('form'));
    }
    if (t.id === 'f-include' || t.id === 'f-exclude') validateSubRegex();
    if (t.id === 'f-savepath') {
      if (t.form?.id === 'extra-form') updateHardlinkPreview();
      else updateLibraryPreview(t.form);
    }
    if (t.id === 'sub-library-season' || t.id === 'sub-series') updateLibraryPreview(t.closest('#sub-form'));
    if (['x-magnets', 'x-series', 'x-download-folder'].includes(t.id)) updateHardlinkPreview();
    if (t.dataset.extraSeason !== undefined) {
      const source = extraSources(t.form)[Number(t.dataset.extraSeason)];
      if (source) {
        if (t.value === '' || !t.validity.valid) S.extraSeasons.delete(source.key);
        else S.extraSeasons.set(source.key, Number(t.value));
      }
      updateHardlinkPreview();
    }
    if (t.id === 'h-dest' || t.id === 'h-season') updateHardlinkPreview();
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.id === 'import-file') {
      importConfigFile(t);
      return;
    }
    if (t.id === 'extra-subs-file') {
      if (t.files && t.files.length) extraSubsUpload(t.dataset.id, t);
      return;
    }
    if (t.closest('#conn-form')) S.formDirty = true;
    if (t.closest('#proxy-form')) S.formDirty = true;
    if (t.closest('#auth-password-form') || t.closest('#auth-security-form')) S.formDirty = true;
    if (t.id === 'f-base') updateSubUrlPreview();
    if (['h-enabled', 'x-files', 'x-download-library'].includes(t.id)) updateHardlinkPreview();
    if (t.id === 'x-library') {
      const target = $('#h-dest', t.form);
      if (t.value && target.value.trim() === S.data.hardlink?.defaultDest) target.value = '';
      if (!t.value && !target.value.trim()) target.value = S.data.hardlink?.defaultDest || '';
      updateHardlinkPreview();
    }
    if (t.id === 'f-path-preset') {
      if (t.value) $('#f-savepath', t.form).value = '';
      updateLibraryPreview(t.form);
    }
  });

  document.addEventListener('invalid', (e) => {
    if (e.target.form?.id !== 'extra-form') return;
    for (let section = e.target.closest('details'); section; section = section.parentElement.closest('details')) {
      if (!section.hidden) section.open = true;
    }
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (S.confirmResolve) { resolveConfirm(false); return; }
    if (S.modal) { closeModal(); return; }
    if (S.drawer) { closeDrawer(); return; }
  });

  /* 点遮罩关闭弹窗的保护。
     1) 只有「按下」和「抬起」都落在遮罩本身，才算一次点击遮罩：在表单里拖选文字
        后松手到弹窗外时，click 会落到共同祖先（遮罩）上，以前会直接把表单关掉。
     2) 落在遮罩右侧滚动条上的点击不算。
     3) 刚打开的一小段时间内忽略，避免动画途中/连点误触。
     4) 弹窗里的表单已经被改过时，不再响应点遮罩，只能用「取消」「×」或 Esc 关闭。 */
  const BACKDROP_MIN_OPEN_MS = 250;
  const backdropKind = (target) => (target && target.dataset ? target.dataset.backdrop || '' : '');
  let pressKind = '';
  let releaseKind = '';
  document.addEventListener('mousedown', (e) => { pressKind = backdropKind(e.target); releaseKind = ''; }, true);
  document.addEventListener('mouseup', (e) => { releaseKind = backdropKind(e.target); }, true);

  document.addEventListener('click', (e) => {
    const kind = backdropKind(e.target);
    const pressed = pressKind;
    const released = releaseKind;
    pressKind = '';
    releaseKind = '';
    if (!kind) return;
    // 起点或终点有一个不在遮罩上：拖选、拖拽、在表单里按下再甩到外面，都不关
    if (pressed !== kind || released !== kind) return;
    // 滚动条区域：clientWidth 不含滚动条，超出即点在滚动条上
    const el = e.target;
    if (el.clientWidth && e.clientX >= el.getBoundingClientRect().left + el.clientWidth) return;
    // 打开后瞬时的点击（动画中、连点）忽略
    if (Date.now() - S.modalOpenedAt < BACKDROP_MIN_OPEN_MS) return;
    if (kind === 'modal') {
      if (S.confirmResolve) { resolveConfirm(false); return; }
      // 已经填过内容：不响应点遮罩（不弹提示），只能用「取消」「×」或 Esc 退出
      if (S.modalEdited) return;
      closeModal();
      return;
    }
    if (kind === 'drawer') closeDrawer();
  });

  let clockEl = null;
  function tickClock() {
    if (!clockEl || !clockEl.isConnected) clockEl = $('#live-time');
    if (clockEl) clockEl.textContent = fmtClock(Date.now());
  }

  async function submitAuthSetup(form) {
    const btn = form.querySelector('button[type="submit"]');
    const username = ($('#auth-setup-user', form)?.value || '').trim() || 'admin';
    const password = $('#auth-setup-pass', form)?.value || '';
    const confirm = $('#auth-setup-confirm', form)?.value || '';
    const remember = !!$('#auth-setup-remember', form)?.checked;
    if (password.length < 8) {
      S.auth.error = '管理员密码至少需要 8 个字符';
      renderAuthGate();
      return;
    }
    if (password !== confirm) {
      S.auth.error = '两次输入的密码不一致';
      renderAuthGate();
      return;
    }
    await withBusy(btn, async () => {
      try {
        const res = await api('auth/setup', { method: 'POST', body: { username, password, remember } });
        acceptSession(res);
        toast('管理员密码已设置', 'success');
        await enterAuthenticatedApp();
      } catch (e) {
        S.auth.error = e.message;
        renderAuthGate();
      }
    });
  }

  async function submitAuthLogin(form) {
    const btn = form.querySelector('button[type="submit"]');
    const username = ($('#auth-login-user', form)?.value || '').trim();
    const password = $('#auth-login-pass', form)?.value || '';
    const remember = !!$('#auth-login-remember', form)?.checked;
    await withBusy(btn, async () => {
      try {
        const res = await api('auth/login', { method: 'POST', body: { username, password, remember } });
        acceptSession(res);
        await enterAuthenticatedApp();
      } catch (e) {
        S.auth.error = e.message;
        renderAuthGate();
      }
    });
  }

  async function submitAuthRecovery(form) {
    const btn = form.querySelector('button[type="submit"]');
    const error = $('#auth-recover-error', form);
    const recoveryCode = $('#auth-recover-code', form).value;
    const newPassword = $('#auth-recover-pass', form).value;
    const confirmed = $('#auth-recover-confirm', form).value;
    await withBusy(btn, async () => {
      error.classList.add('hidden');
      try {
        if (newPassword !== confirmed) throw new Error('两次输入的新密码不一致');
        const st = await api('auth/status');
        if (!form.isConnected) return;
        if (st.authenticated) {
          acceptSession(st);
          await enterAuthenticatedApp();
          return;
        }
        applyAuthStatus(st);
        if (st.corrupt || !st.initialized) {
          renderAuthGate();
          return;
        }
        await api('auth/recover', { method: 'POST', body: { recoveryCode, newPassword } });
        S.auth.recovering = false;
        S.auth.error = '';
        renderAuthGate();
        $('#auth-login-pass')?.focus();
        toast('密码已重置，请使用新密码登录', 'success');
      } catch (err) {
        if (!form.isConnected || err.authHandled) return;
        error.textContent = err.message;
        error.classList.remove('hidden');
      }
    });
  }

  async function submitRecoveryCode(form) {
    const btn = form.querySelector('button[type="submit"]');
    const passwordInput = $('#sec-recovery-pass', form);
    await withBusy(btn, async () => {
      let result;
      try {
        const body = passwordInput ? { currentPassword: passwordInput.value } : {};
        result = await api('auth/recovery-code', { method: 'POST', body });
      } catch (error) {
        if (passwordInput || error.code !== 'EMPTY_CURRENT_PASSWORD' || !form.isConnected) throw error;
        openModal(recoveryCodeModalHTML({ prompted: true, error: error.message }), 'recovery-code', {
          returnFocus: S.modal?.returnFocus,
        });
        return;
      }
      S.auth.security = result.security;
      const section = $('#sec-recovery');
      if (section) {
        const template = document.createElement('template');
        template.innerHTML = recoveryCodeSectionHTML(S.auth.security);
        patchNode(section, template.content.firstElementChild);
      }
      if (!form.isConnected) return;
      openModal(recoveryCodeModalHTML(result), 'recovery-code', {
        returnFocus: $('[data-action="open-recovery-code"]'),
      });
    });
  }

  async function doBypassLogin(btn) {
    await withBusy(btn, async () => {
      try {
        const res = await api('auth/bypass', { method: 'POST', body: {} });
        acceptSession(res);
        await enterAuthenticatedApp();
      } catch (e) {
        S.auth.error = e.message;
        renderAuthGate();
      }
    });
  }

  async function doLogout() {
    try {
      await api('auth/logout', { method: 'POST', body: {} });
    } catch (e) {
      if (!e.authHandled) toast(e.message, 'error', '退出登录失败');
      return;
    }
    clearBusinessState();
    S.auth.authenticated = false;
    S.auth.error = '';
    try {
      const st = await api('auth/status');
      applyAuthStatus(st, '');
    } catch { /* ignore */ }
    renderAuthGate();
  }

  async function doLogoutAll() {
    const curInput = $('#sec-cur-pass') || $('#sec-settings-pass');
    const currentPassword = curInput ? curInput.value : '';
    if (!currentPassword) {
      toast('请先在上方「当前密码」输入框填写当前管理员密码，再点注销全部设备', 'warn');
      if (curInput) curInput.focus();
      return;
    }
    const ok = await askConfirm({
      title: '注销全部设备',
      message: '将立即吊销包括当前浏览器在内的全部登录会话，所有设备需要重新登录。',
      confirmText: '确认注销全部',
      danger: true,
    });
    if (!ok) return;
    try {
      await api('auth/logout-all', { method: 'POST', body: { currentPassword } });
      toast('已注销全部设备', 'success');
      clearBusinessState();
      S.auth.authenticated = false;
      const st = await api('auth/status');
      applyAuthStatus(st, '');
      renderAuthGate();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  async function submitAuthPassword(form) {
    const btn = form.querySelector('button[type="submit"]');
    const username = ($('#sec-user', form)?.value || '').trim();
    const currentPassword = $('#sec-cur-pass', form)?.value || '';
    const newPassword = $('#sec-new-pass', form)?.value || '';
    const newPassword2 = $('#sec-new-pass2', form)?.value || '';
    if (newPassword.length < 8) { toast('新密码至少需要 8 个字符', 'warn'); return; }
    if (newPassword !== newPassword2) { toast('两次输入的新密码不一致', 'warn'); return; }
    await withBusy(btn, async () => {
      try {
        const res = await api('auth/password', {
          method: 'PUT',
          body: { username, currentPassword, newPassword },
        });
        acceptSession(res);
        S.formDirty = false;
        renderView();
        promptRecoveryCode();
        toast('管理员密码已更新，其他设备会话已吊销', 'success');
      } catch (e) {
        toast(e.message, 'error');
      }
    });
  }

  async function submitAuthSecurity(form) {
    const btn = form.querySelector('button[type="submit"]');
    const bypassEnabled = !!$('#sec-bypass-enabled', form)?.checked;
    const bypassAllowlist = $('#sec-bypass-list', form)?.value || '';
    const trustedProxies = $('#sec-trusted-proxies', form)?.value || '';
    const currentPassword = $('#sec-settings-pass', form)?.value || '';
    if (!currentPassword) { toast('保存安全设置前请输入当前管理员密码', 'warn'); return; }
    await withBusy(btn, async () => {
      try {
        const res = await api('auth/security', {
          method: 'PUT',
          body: { bypassEnabled, bypassAllowlist, trustedProxies, currentPassword },
        });
        S.auth.security = res.security;
        S.formDirty = false;
        renderView();
        toast('安全访问设置已保存', 'success');
      } catch (e) {
        toast(e.message, 'error');
      }
    });
  }

  async function boot() {
    applyTheme(document.documentElement.getAttribute('data-theme') || 'light', false);
    paintStaticIcons();
    tickClock();
    setInterval(tickClock, 1000);
    if (!location.hash) history.replaceState(null, '', '#/overview');
    lastHash = location.hash;
    S.view = readRoute();
    window.addEventListener('hashchange', onHashChange);
    // 弹层打开时，返回键先关弹层（见 onPopState），没有弹层才离开页面
    window.addEventListener('popstate', onPopState);
    // 导航栏、卡片里的「去设置」等站内链接统一走 replaceState
    document.addEventListener('click', onRouteLinkClick);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && S.auth.authenticated) {
        refresh({ soft: true, poll: true });
        loadQbStatus(false, { poll: true });
        showUpdateReminder();
        checkForUpdatesIfDue();
      }
    });
    await checkAuthAndBoot();
  }

  boot();
})();
