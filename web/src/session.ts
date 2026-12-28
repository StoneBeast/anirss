import type { paths } from './api.generated'
import type { newExtraDraft } from './extras-helpers'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

// 只取成功 JSON 正文，保留页面独有的匿名、加载和错误状态。
type Success<T extends { responses: object }> = T['responses'][keyof T['responses'] & (200 | 201 | 202)]
type Json<T extends { responses: object }> = T extends T
  ? Success<T> extends { content: { 'application/json': infer Body } } ? Body : never
  : never
// 对互斥响应分支，允许页面直接读取不存在的属性（其类型为 undefined）。
type UnionKeys<T> = T extends T ? keyof T : never
type WithAbsentKeys<T, Keys extends PropertyKey = UnionKeys<T>> = T extends T
  ? T & Partial<Record<Exclude<Keys, keyof T>, never>>
  : never
type StateResponse = Json<paths['/api/state']['get']>
type PublicSub = StateResponse['subs'][number]
type PublicExtra = StateResponse['extras'][number]
type ExtrasStatus = Json<paths['/api/extras/status']['post']>
type ExtrasStatusResponse = Omit<ExtrasStatus, 'extras'> & { extras: ExtraItem[] }
type PublicDownload = StateResponse['downloads'][number]
type AuthStatus = Json<paths['/api/auth/status']['get']>
// 认证视图还允许登录失效等由客户端构造的中间状态。
type AuthFields = WithAbsentKeys<AuthStatus>
export type Auth = Pick<AuthFields, 'initialized' | 'authenticated'> &
  Partial<Omit<AuthFields, 'initialized' | 'authenticated'>>
export interface RecoveryModalState {
  prompted?: boolean
  skipPassword?: boolean
  recoveryCode?: string
  error?: string
}
export class ApiError extends Error {
  code: string
  status: number
  constructor(message: string, code = '', status = 0) {
    super(message)
    this.code = code
    this.status = status
  }
}
export type Site = Pick<StateResponse['bases'][number], 'id' | 'name' | 'url'> & Partial<Pick<StateResponse['bases'][number], 'note'>>
export interface SubInput {
  baseId: string
  path: string
  name: string
  url: string
  include: string
  exclude: string
  intervalMin: number
  maxPerCheck: number
  enabled: boolean
}
export type SubPreset = Pick<SubInput, 'name' | 'baseId' | 'path'>
// 历史 qB 快照可为对象、数组或 null。已知字段仍使用生成契约；页面沿用
// 旧快照的可选显示字段，不把任意历史扩展字段声明成后端强制序列化字段。
type QbTestSuccess = Json<paths['/api/qb/test']['post']>
export type QbTestView = Partial<Pick<QbTestSuccess, 'version' | 'webapi' | 'defaultSavePath'>> & {
  ok: boolean
  error?: string
  at?: number
}
type QbConfig = Omit<StateResponse['qb'], 'lastTest'> & { lastTest: QbTestView | null }
type SavedQb = Json<paths['/api/qb/config']['put']>
type SaveQbResponse = Omit<SavedQb, 'qb'> & { qb: Omit<SavedQb['qb'], 'lastTest'> & Pick<QbConfig, 'lastTest'> }
export type QbInput = Omit<QbConfig, 'hasPassword' | 'verifiedAt' | 'lastTest'> & { password: string; clearPassword: boolean }
export const proxyScopes = {
  rss: 'RSS 订阅', search: '番剧搜索', metadata: '番剧信息', images: '图片资源',
  torrents: '种子下载', subtitles: '字幕下载', updates: '软件更新'
} as const
export type ProxyScope = keyof typeof proxyScopes
type ProxyConfig = StateResponse['proxy']
export type ProxyInput = Omit<ProxyConfig, 'hasPassword' | 'configured' | 'label'> & { password: string; clearPassword: boolean }
export interface LogEntry { at: number; level: string; msg: string }
type Release = Json<paths['/api/updates/check']['post']>
export type UpdateResult = Partial<Release> & { error?: string }
export type HardlinkConfig = StateResponse['hardlink']
export interface ExtraQbInfo {
  state?: string
  progress?: number
  size?: number
  dlspeed?: number
  upspeed?: number
  eta?: number
  savePath?: string
  name?: string
}
// 旧补番扩展字段由 Store 原样返回，兼容视图只为这些未建模字段保留原有类型。
type PublicExtraHardlink = NonNullable<PublicExtra['hardlink']>
export type ExtraHardlink = Pick<PublicExtraHardlink,
  'dest' | 'destResolved' | 'enabled' | 'done' | 'rename' | 'offset' | 'subOffset'> & {
  layout: string
  lastDest: string
  season: number
  at: number
  files: number
  videos: number
  subs: number
  linked: number
  existed: number
  conflicts: number
  skipped: number
  bytes: number
  error: string
  attempts: number
  retryAt: number
}
export type ExtraItem = Pick<PublicExtra, 'id' | 'name' | 'source' | 'ok'> &
  Partial<Pick<PublicExtra, 'libraryId' | 'seriesName' | 'paused' | 'error' | 'subs' | 'episode' | 'episodeLabel' | 'episodeKind'>> & {
  magnet?: string
  hash?: string
  fileName?: string
  savePath?: string
  category?: string
  tags?: string
  createdAt: number
  qb?: ExtraQbInfo | null
  hardlink?: ExtraHardlink | null
}
export type QbLiveStatus = Json<paths['/api/qb/status']['get']>
type ExtraPreviewResponse = Json<paths['/api/extras/preview-paths']['post']>
export type ExtraPreviewEntry = WithAbsentKeys<ExtraPreviewResponse['entries'][number]>
type ResolvedLibrary = Json<paths['/api/media-library/resolve']['post']>
export type LibraryResolution = Omit<ResolvedLibrary, 'import'> & { import: WithAbsentKeys<ResolvedLibrary['import']> }
// 快照使用真实生成契约。对未明确建模的历史记录名、路径与时间等，
// 保留现有兼容视图；它们不属于新增的严格响应字段。
type SubView = Pick<PublicSub,
  'id' | 'include' | 'exclude' | 'intervalMin' | 'maxPerCheck' | 'enabled' | 'checking' |
  'queued' | 'needsSeed' | 'seenCount' | 'savePath' | 'seriesName' | 'librarySeason' | 'libraryId' | 'category' | 'tags'> &
  Pick<SubInput, 'baseId' | 'path' | 'name' | 'url'> & {
  nextCheckAt?: number
  totalDownloads: number
  lastCheck?: { ok: boolean; at: number; error?: string; newCount?: number; downloaded?: number } | null
  meta?: Partial<Pick<PublicSub['meta'], 'title' | 'hasCover' | 'airWeekday' | 'fetchedAt' | 'homeUrl' | 'bgmUrl'>> & {
    episodes?: PublicSub['meta']['episodes'] | number
  }
}
type DownloadView = Pick<PublicDownload, 'id' | 'status'> & Partial<Pick<PublicDownload, 'episodeLabel' | 'dedupe'>> & {
  title: string; createdAt: number; savePath?: string; subName?: string; mode?: string; error?: string
}
export type Snapshot = Pick<StateResponse, 'app' | 'stats'> & {
  proxy: ProxyConfig
  qb: QbConfig
  hardlink?: HardlinkConfig
  bases: Site[]
  paths: LibraryPath[]
  extras: ExtraItem[]
  subs: SubView[]
  downloads: DownloadView[]
  logs: StateResponse['logs']
}

export const useSession = defineStore('session', () => {
  const auth = ref<Auth>()
  const data = ref<Snapshot>()
  const busy = ref(false)
  const error = ref('')
  const authEpoch = ref(0)
  const securityError = ref('')
  const recoveryModal = ref<RecoveryModalState>()
  const DISMISSED_UPDATE_KEY = import.meta.env.MODE === 'stable' ? 'anirss-dismissed-update-version' : 'anirss-next.dismissed-update'
  const updateChecking = ref(false)
  const updateResult = ref<UpdateResult>()
  const qbLive = ref<QbLiveStatus>()
  const extraDraft = ref<ReturnType<typeof newExtraDraft> | null>(null)
  const expandedExtras = ref(new Set<string>())
  const subDraft = ref<SubDraft | null>(null)
  const dismissedUpdate = ref('')
  try { dismissedUpdate.value = localStorage.getItem(DISMISSED_UPDATE_KEY) || '' } catch { /* ignore */ }
  let nextUpdateCheckAt = 0
  let stateEtag = ''
  let pollingEpoch: number | undefined
  // 后台快照只能在同一会话、同一轮前台操作内落地。
  let stateRevision = 0

  function isPublicAuthPath(path: string) {
    const clean = path.replace(/^\/+/, '').split('?')[0]
    return clean === 'auth/status' || clean === 'auth/setup' || clean === 'auth/login' || clean === 'auth/bypass' || clean === 'auth/recover'
  }

  function clearBusinessState() {
    authEpoch.value++
    data.value = undefined
    checkMessage.value = ''
    securityError.value = ''
    recoveryModal.value = undefined
    updateChecking.value = false
    updateResult.value = undefined
    nextUpdateCheckAt = 0
    qbLive.value = undefined
    extraDraft.value = null
    expandedExtras.value.clear()
    subDraft.value = null
    stateEtag = ''
  }

  function handleSessionLost(errData?: { code?: string; error?: string }) {
    clearBusinessState()
    const epoch = authEpoch.value
    if (errData?.code === 'AUTH_CORRUPT') {
      auth.value = { initialized: true, authenticated: false, corrupt: true, error: errData.error || '' }
      error.value = errData.error || '管理员鉴权状态损坏，已拒绝降级为匿名访问。'
      return
    }
    if (errData?.code === 'AUTH_SETUP_REQUIRED') {
      auth.value = { initialized: false, authenticated: false }
      error.value = ''
    } else {
      auth.value = { ...(auth.value ?? { initialized: true }), authenticated: false }
      error.value = '登录状态已失效，请重新登录'
    }
    request<AuthStatus>('auth/status').then(st => {
      if (epoch !== authEpoch.value) return
      if (st.authenticated) {
        auth.value = st
        error.value = ''
        sync()
        return
      }
      auth.value = st
    }).catch(() => { /* 保持当前登录门禁 */ })
  }

  async function request<T>(path: string, body?: object, method = body ? 'POST' : 'GET', signal?: AbortSignal): Promise<T> {
    const epoch = authEpoch.value
    const foreground = method !== 'GET' || path === 'state'
    if (foreground) stateRevision++
    const headers = new Headers()
    if (body) {
      headers.set('Content-Type', 'application/json')
      if (auth.value?.csrfToken) headers.set('X-CSRF-Token', auth.value.csrfToken)
    }
    const res = await fetch('./api/' + path, {
      headers, method, signal, cache: 'no-store',
      body: JSON.stringify(body)
    })
    const result = res.ok ? await res.json() : await res.json().catch(() => ({}))
    if (epoch !== authEpoch.value) throw new Error('会话已变更，请刷新后重试')
    if (foreground) stateRevision++
    if ((res.status === 401 || res.status === 503) && !isPublicAuthPath(path)) {
      handleSessionLost(result)
    }
    if (!res.ok) throw new ApiError(result.error || '请求失败', result.code || '', res.status)
    return result
  }

  function promptRecoveryCode() {
    const security = auth.value?.security
    if (auth.value?.sessionType !== 'password' || !security?.recoveryCodePrompt || recoveryModal.value) return
    recoveryModal.value = {
      prompted: true,
      skipPassword: Boolean(security.canGenerateRecoveryCodeWithoutPassword)
    }
  }

  function openRecoveryModal(opts: RecoveryModalState = {}) {
    recoveryModal.value = { ...opts }
  }

  function closeRecoveryModal() {
    recoveryModal.value = undefined
  }

  async function sync(action?: 'setup' | 'login' | 'logout' | 'bypass', credentials?: object) {
    if (busy.value) return
    const wasAuthenticated = Boolean(auth.value?.authenticated && data.value)
    busy.value = true
    error.value = ''
    try {
      if (action === 'logout') {
        await request('auth/logout', {})
        clearBusinessState()
        auth.value = await request<AuthStatus>('auth/status')
        return
      }
      if (action) {
        await request('auth/' + action, credentials ?? {})
        authEpoch.value++
      }
      let status = await request<AuthStatus>('auth/status')
      if (!action && !status.corrupt && status.initialized && !status.authenticated && status.bypassEligible && !status.bypassPaused) {
        auth.value = status
        try {
          await request('auth/bypass', {})
          authEpoch.value++
          status = await request<AuthStatus>('auth/status')
        } catch {
          // 免密进入失败时回退登录页
        }
      }
      auth.value = status
      if (status.authenticated) {
        const epoch = authEpoch.value
        const snapshot = await request<Snapshot>('state')
        if (epoch === authEpoch.value) {
          data.value = snapshot
          if (!wasAuthenticated || action) promptRecoveryCode()
        }
      } else {
        clearBusinessState()
        if (wasAuthenticated && !action) error.value = '登录状态已失效，请重新登录'
      }
    } catch (e) {
      error.value = e instanceof Error ? e.message : '无法连接服务'
    } finally {
      busy.value = false
    }
  }

  async function pollState() {
    const epoch = authEpoch.value
    // A request from a discarded session must neither block this session nor
    // release its current polling lock when the older request later finishes.
    if (!auth.value?.authenticated || busy.value || pollingEpoch === epoch) return
    const revision = stateRevision
    pollingEpoch = epoch
    try {
      const headers = new Headers({ 'X-AniRSS-Poll': '1' })
      if (stateEtag) headers.set('If-None-Match', stateEtag)
      const res = await fetch('./api/state', { headers, cache: 'no-store' })
      if (epoch !== authEpoch.value) return
      if (res.status === 304) return
      const payload = res.ok ? await res.json() : await res.json().catch(() => ({}))
      if (epoch !== authEpoch.value || revision !== stateRevision || busy.value) return
      if (res.status === 401 || res.status === 503) {
        handleSessionLost(payload)
        return
      }
      if (!res.ok) return
      const etag = res.headers.get('etag')
      if (etag) stateEtag = etag
      data.value = payload as Snapshot
    } catch {
      /* 弱网后台轮询失败静默保留当前视图 */
    } finally {
      if (pollingEpoch === epoch) pollingEpoch = undefined
    }
  }
  async function loadSecurity() {
    if (!auth.value?.authenticated) return
    const epoch = authEpoch.value
    securityError.value = ''
    try {
      const { security } = await request<Json<paths['/api/auth/security']['get']>>('auth/security')
      if (epoch !== authEpoch.value || !auth.value) return
      auth.value = { ...auth.value, security }
    } catch (e) {
      if (epoch !== authEpoch.value) return
      securityError.value = e instanceof Error ? e.message : '读取安全设置失败'
    }
  }

  async function changePassword(input: { username: string; currentPassword: string; newPassword: string }) {
    if (busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      const res = await request<Json<paths['/api/auth/password']['put']>>(
        'auth/password', input, 'PUT')
      authEpoch.value++
      // The old request's finally cannot touch the new authentication epoch.
      // Release its loading state now so a new update check can start.
      updateChecking.value = false
      auth.value = {
        ...(auth.value ?? { initialized: true, authenticated: true }),
        initialized: true,
        authenticated: true,
        username: res.username,
        sessionType: res.sessionType,
        csrfToken: res.csrfToken,
        security: res.security
      }
      promptRecoveryCode()
      return res
    } finally {
      busy.value = false
    }
  }

  async function generateRecoveryCode(currentPassword?: string) {
    const body = currentPassword ? { currentPassword } : {}
    const res = await request<Json<paths['/api/auth/recovery-code']['post']>>('auth/recovery-code', body)
    if (auth.value) auth.value = { ...auth.value, security: res.security }
    return res
  }

  async function recoverPassword(recoveryCode: string, newPassword: string) {
    await request('auth/recover', { recoveryCode, newPassword })
    auth.value = await request<AuthStatus>('auth/status')
  }

  async function updateSecurity(input: { bypassEnabled: boolean; bypassAllowlist: string; trustedProxies: string; currentPassword: string }) {
    if (busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      const res = await request<Json<paths['/api/auth/security']['put']>>('auth/security', input, 'PUT')
      if (auth.value) auth.value = { ...auth.value, security: res.security }
      return res.security
    } finally {
      busy.value = false
    }
  }

  async function logoutAll(currentPassword: string) {
    if (busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      await request('auth/logout-all', { currentPassword })
      clearBusinessState()
      auth.value = await request<AuthStatus>('auth/status')
    } finally {
      busy.value = false
    }
  }
  async function setEnabled(id: string, enabled: boolean) {
    if (!data.value || busy.value) return
    busy.value = true
    error.value = ''
    try {
      await request('subs/' + encodeURIComponent(id) + '/toggle', { enabled })
      data.value = await request<Snapshot>('state')
    } catch (e) {
      error.value = e instanceof Error ? e.message : '无法更新追番状态，请刷新核对'
    } finally {
      busy.value = false
    }
  }
  async function refreshMeta(id: string) {
    const snapshot = data.value
    if (!snapshot || busy.value) return
    busy.value = true
    error.value = ''
    try {
      const { sub } = await request<Omit<Json<paths['/api/subs/{id}/meta']['post']>, 'sub'> & { sub: SubView }>('subs/' + encodeURIComponent(id) + '/meta', {})
      const index = snapshot.subs.findIndex(item => item.id === id)
      if (index >= 0) snapshot.subs[index] = sub
    } catch (e) {
      error.value = e instanceof Error ? e.message : '刷新番组信息失败'
    } finally {
      busy.value = false
    }
  }
  async function saveSub(input: SubInput & {
    libraryId: string; seriesName: string; librarySeason: number | ''; savePath: string
    category: string; tags: string; resetSeen: boolean
  }, original?: Snapshot['subs'][number]) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    error.value = ''
    try {
      const { url, path, baseId, ...settings } = input
      const source = baseId ? { baseId, path } : { baseId: '', path: '', url }
      const unchanged = original && original.baseId === baseId &&
        (baseId ? original.path === path : original.url === url)
      const payload = unchanged ? settings : { ...settings, ...source }
      const result: WithAbsentKeys<Json<paths['/api/subs/{id}']['put']> | Json<paths['/api/subs']['post']>> = original
        ? await request<Json<paths['/api/subs/{id}']['put']>>('subs/' + encodeURIComponent(original.id),
          payload, 'PUT')
        : await request<Json<paths['/api/subs']['post']>>('subs', payload)
      try {
        data.value = await request<Snapshot>('state')
        error.value = result.warning || ''
      } catch {
        error.value = '已保存，请刷新列表'
      }
    } finally {
      busy.value = false
    }
  }
  function previewDraft(url: string, include: string, exclude: string, signal: AbortSignal) {
    return request<Json<paths['/api/preview']['post']>>('preview', { url, include, exclude }, 'POST', signal)
  }
  const checkMessage = ref('')
  async function checkSub(id?: string, existing = false) {
    if (!data.value || busy.value) return
    busy.value = true
    error.value = checkMessage.value = ''
    try {
      if (id) {
        const result = await request<Json<paths['/api/subs/{id}/check' | '/api/subs/{id}/download-existing']['post']>>(
          'subs/' + encodeURIComponent(id) + (existing ? '/download-existing' : '/check'), { includeExisting: true })
        const duplicates = result.duplicates || 0
        checkMessage.value = [
          '检查完成，新增 ' + result.newCount + ' 条', '提交 ' + (result.downloaded - duplicates) + ' 条',
          duplicates && '重复 ' + duplicates + ' 条',
          result.skippedCount && '手动跳过 ' + result.skippedCount + ' 条',
          result.failed && '失败 ' + result.failed + ' 条'
        ].filter(Boolean).join('，')
      } else {
        const r = await request<Json<paths['/api/check-all']['post']>>('check-all', {})
        checkMessage.value = r.started ? '已开始检查 ' + r.started + ' 个追番，后台执行中'
          : r.total ? '所有追番都在检查队列中' : '没有启用的追番'
      }
      data.value = await request<Snapshot>('state')
    } catch (e) {
      error.value = e instanceof Error ? e.message : '检查失败'
    } finally {
      busy.value = false
    }
  }
  async function deleteSub(id: string) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    error.value = ''
    try {
      await request('subs/' + encodeURIComponent(id), {}, 'DELETE')
      data.value.subs = data.value.subs.filter(sub => sub.id !== id)
      try {
        data.value = await request<Snapshot>('state')
      } catch {
        error.value = '追番已删除，请刷新列表'
      }
    } finally {
      busy.value = false
    }
  }
  function resolveLibrary(context: { libraryId: string; seriesName?: string; name: string; season: number | '' | string }, signal?: AbortSignal) {
    return request<LibraryResolution>('media-library/resolve', context, 'POST', signal)
  }
  function browseDirectories(path: string, signal?: AbortSignal) {
    return request<Json<paths['/api/media-library/directories']['post']>>('media-library/directories', { path }, 'POST', signal)
  }
  function mediaIntake(action: 'preview' | 'apply', body: object) {
    return request<MediaIntakeReport>('media-library/' + action, body)
  }
  function mediaTool(mode: 'subtitles' | 'rename', action: 'preview' | 'apply', body: object, signal?: AbortSignal) {
    return request<MediaToolReport>('media-library/' + mode + '/' + action, body, 'POST', signal)
  }
  function probeLibrary(root: string) {
    return request<Json<paths['/api/hardlink/probe']['get']>>(
      'hardlink/probe?path=' + encodeURIComponent(root))
  }
  async function setDefaultPath(libraryId: string) {
    if (busy.value || !data.value) return
    busy.value = true
    error.value = ''
    try {
      const saved = await request<Json<paths['/api/paths/default-download']['put']>>('paths/default-download', { libraryId }, 'PUT')
      for (const path of data.value.paths) path.isDefault = path.id === saved.libraryId
    } catch (e) {
      error.value = e instanceof Error ? e.message : '设置默认目录失败'
    } finally {
      busy.value = false
    }
  }
  async function changePath(id: string, input?: PathInput) {
    if (busy.value || !data.value) throw new Error('请稍后重试')
    busy.value = true
    error.value = ''
    try {
      await request(id ? 'paths/' + encodeURIComponent(id) : 'paths', input ?? {},
        !input ? 'DELETE' : id ? 'PUT' : 'POST')
      try {
        data.value = await request<Snapshot>('state')
      } catch {
        error.value = '媒体库已更新，请刷新列表'
      }
    } finally {
      busy.value = false
    }
  }
  function resolveName(url: string, signal: AbortSignal) {
    return request<Json<paths['/api/resolve']['post']>>('resolve', { url }, 'POST', signal)
  }
  async function clearDownloads() {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    error.value = ''
    try {
      await request('downloads', {}, 'DELETE')
      data.value.downloads = []
      try {
        data.value = await request<Snapshot>('state')
      } catch {
        error.value = '记录已清空，请刷新数据'
      }
    } finally {
      busy.value = false
    }
  }
  async function updateDownload(id: string, action: 'retry' | 'allow-redownload') {
    if (!data.value || busy.value) return
    busy.value = true
    error.value = ''
    try {
      const response = await request<Json<paths['/api/downloads/{id}/retry' | '/api/downloads/{id}/allow-redownload']['post']>>(
        'downloads/' + encodeURIComponent(id) + '/' + action, {})
      data.value = await request<Snapshot>('state')
      if (!response.ok) throw new Error(typeof response.record.error === 'string' && response.record.error || '重试失败')
      return action === 'retry' ? '已重新提交到 qBittorrent' : '已允许重新下载该条目（下次检查会重新提交）'
    } catch (e) {
      error.value = e instanceof Error ? e.message : '操作失败'
    } finally {
      busy.value = false
    }
  }
  async function downloadItem(id: string, key: string, force: boolean) {
    const { record } = await request<Json<paths['/api/subs/{id}/download']['post']>>(
      'subs/' + encodeURIComponent(id) + '/download', { key, force })
    if (record.status === 'duplicate') return '相同地址已经提交过，已跳过'
    if (record.status !== 'ok') throw new Error(record.error || '下载失败')
    return force ? '已忽略下载记录，重新提交到 qBittorrent' : '已提交到 qBittorrent'
  }
  function skipItem(id: string, key: string, skipped: boolean) {
    return request<Json<paths['/api/subs/{id}/skip-item']['put']>>(
      'subs/' + encodeURIComponent(id) + '/skip-item', { key, skipped }, 'PUT')
  }
  function preview(id: string, signal: AbortSignal) {
    return request<Json<paths['/api/subs/{id}/preview']['post']>>('subs/' + encodeURIComponent(id) + '/preview', {}, 'POST', signal)
  }
  function search(q: string, baseId: string, signal: AbortSignal, phase: 'core' | 'full' = 'core') {
    const params = new URLSearchParams({ q, baseId, phase })
    return request<SearchResponse>('search?' + params, undefined, 'GET', signal)
  }
  async function saveQb(input: QbInput) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      const { qb } = await request<SaveQbResponse>('qb/config', input, 'PUT')
      clearQbLive()
      data.value.qb = qb
      return qb
    } finally {
      busy.value = false
    }
  }
  async function testQb(input: QbInput, signal: AbortSignal) {
    const current = data.value
    const result = await request<Json<paths['/api/qb/test']['post']>>(
      'qb/test', { ...input, useSavedPassword: !input.clearPassword }, 'POST', signal)
    // 只有后端能判定草稿是否与已保存的凭据一致。
    const snapshot = await request<Snapshot>('state', undefined, 'GET', signal).catch(() => undefined)
    if (snapshot && current && data.value === current) current.qb = snapshot.qb
    return result
  }
  let qbRevision = 0
  let liveExpiry: number | undefined
  watch(qbLive, value => {
    window.clearTimeout(liveExpiry)
    if (value) liveExpiry = window.setTimeout(() => { qbLive.value = undefined }, 60000)
  })
  function clearQbLive() {
    qbRevision++
    qbLive.value = undefined
  }
  watch([
    () => data.value?.qb.baseUrl, () => data.value?.qb.username,
    () => data.value?.qb.verifiedAt, () => data.value?.qb.lastTest?.at
  ], clearQbLive, { flush: 'sync' })

  async function qbStatus(signal?: AbortSignal, force = true) {
    const revision = ++qbRevision
    const epoch = authEpoch.value
    const current = () => revision === qbRevision && epoch === authEpoch.value && !signal?.aborted
    try {
      const result = await request<QbLiveStatus>(
        'qb/status' + (force ? '?force=1' : ''), undefined, 'GET', signal)
      if (current()) qbLive.value = result
      return result
    } catch (e) {
      if (current()) {
        qbLive.value = { ok: false, error: e instanceof Error ? e.message : '无法连接 qBittorrent', at: Date.now() }
      }
      throw e
    }
  }
  async function loadQbLive(force = false, signal?: AbortSignal) {
    const qb = data.value?.qb
    if (!qb?.baseUrl || (!qb.verifiedAt && !qb.lastTest)) {
      clearQbLive()
      return
    }
    try { await qbStatus(signal, force) } catch { /* 状态已由 qbStatus 更新 */ }
  }
  function previewExtraPaths(body: object, signal?: AbortSignal) {
    return request<Omit<ExtraPreviewResponse, 'entries'> & { entries: ExtraPreviewEntry[] }>('extras/preview-paths', body, 'POST', signal)
  }
  function submitExtraItem(isFile: boolean, body: object) {
    return request<Json<paths['/api/extras' | '/api/extras/upload']['post']>>(isFile ? 'extras/upload' : 'extras', body)
  }
  async function refreshExtrasStatus() {
    if (!data.value) return { ok: false, error: '未就绪' }
    const epoch = authEpoch.value
    const result = await request<ExtrasStatusResponse>('extras/status', {})
    if (epoch === authEpoch.value && data.value && Array.isArray(result.extras)) {
      data.value.extras = result.extras
    }
    return result
  }
  async function deleteExtra(id: string, withTorrent = false) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    error.value = ''
    try {
      const qs = withTorrent ? '?deleteTorrent=1&deleteFiles=1' : ''
      await request('extras/' + encodeURIComponent(id) + qs, {}, 'DELETE')
      data.value.extras = data.value.extras.filter(x => x.id !== id)
      try {
        data.value = await request<Snapshot>('state')
      } catch {
        error.value = '补番已删除，请刷新列表'
      }
    } finally {
      busy.value = false
    }
  }
  async function saveHardlinkConfig(payload: HardlinkConfig) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      const { hardlink } = await request<Json<paths['/api/hardlink']['put']>>('hardlink', payload, 'PUT')
      data.value.hardlink = hardlink
      return hardlink
    } finally {
      busy.value = false
    }
  }
  async function updateExtraHardlink(id: string, payload: object) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      await request('extras/' + encodeURIComponent(id) + '/hardlink', payload, 'PUT')
      data.value = await request<Snapshot>('state')
    } finally {
      busy.value = false
    }
  }
  async function linkExtraNow(id: string) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      const res = await request<Json<paths['/api/extras/{id}/hardlink']['post']>>(
        'extras/' + encodeURIComponent(id) + '/hardlink', {})
      data.value = await request<Snapshot>('state')
      return res.result
    } finally {
      busy.value = false
    }
  }
  async function uploadExtraSubs(id: string, files: { name: string; data: string }[], label: string) {
    const res = await request<Json<paths['/api/extras/{id}/subs/upload']['post']>>(
      'extras/' + encodeURIComponent(id) + '/subs/upload', { files, label })
    if (data.value) data.value = await request<Snapshot>('state')
    return res
  }
  async function fetchExtraSubs(id: string, url: string, label: string) {
    const res = await request<Json<paths['/api/extras/{id}/subs/fetch']['post']>>(
      'extras/' + encodeURIComponent(id) + '/subs/fetch', { url, label })
    if (data.value) data.value = await request<Snapshot>('state')
    return res
  }
  async function deleteExtraSubs(id: string, opts: { name?: string; all?: boolean }) {
    const qs = opts.all ? '?all=1' : '?name=' + encodeURIComponent(opts.name || '')
    await request('extras/' + encodeURIComponent(id) + '/subs' + qs, {}, 'DELETE')
    if (data.value) data.value = await request<Snapshot>('state')
  }
  async function saveProxy(input: ProxyInput) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      const { proxy } = await request<Json<paths['/api/proxy']['put']>>('proxy', input, 'PUT')
      data.value.proxy = proxy
      return proxy
    } finally {
      busy.value = false
    }
  }
  function testProxy(input: ProxyInput, signal: AbortSignal) {
    return request<Json<paths['/api/proxy/test']['post']>>('proxy/test', {
      ...input, useSavedPassword: !input.clearPassword, url: 'https://mikanime.tv/'
    }, 'POST', signal)
  }
  function fetchLogs() {
    return request<Json<paths['/api/logs']['get']>>('logs')
  }
  async function importConfig(payload: unknown) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    error.value = ''
    try {
      const result = await request<Json<paths['/api/import']['post']>>('import', payload as object)
      if (result.imported.qb) clearQbLive()
      data.value = await request<Snapshot>('state')
      return result
    } finally {
      busy.value = false
    }
  }
  async function checkForUpdates(background = false) {
    if (updateChecking.value) return
    const epoch = authEpoch.value
    updateChecking.value = true
    try {
      const result = await request<Release>('updates/check', {})
      if (epoch !== authEpoch.value) return
      nextUpdateCheckAt = Date.now() + 6 * 3600 * 1000
      updateResult.value = result
    } catch (e) {
      if (epoch !== authEpoch.value) return
      nextUpdateCheckAt = Date.now() + 3600 * 1000
      if (!background) updateResult.value = { error: e instanceof Error ? e.message : '检查更新失败' }
    } finally {
      if (epoch === authEpoch.value) updateChecking.value = false
    }
  }
  function checkForUpdatesIfDue() {
    if (data.value && auth.value?.authenticated && document.visibilityState === 'visible' && Date.now() >= nextUpdateCheckAt) {
      void checkForUpdates(true)
    }
  }
  function dismissUpdateReminder(version: string) {
    dismissedUpdate.value = version
    try { localStorage.setItem(DISMISSED_UPDATE_KEY, version) } catch { /* ignore */ }
  }
  return { auth, data, busy, error, securityError, recoveryModal, updateChecking, updateResult, qbLive, extraDraft, expandedExtras, subDraft, dismissedUpdate, sync, pollState, loadSecurity, changePassword, generateRecoveryCode, recoverPassword, updateSecurity, logoutAll, openRecoveryModal, closeRecoveryModal, setEnabled, saveSub, refreshMeta, checkMessage, checkSub, deleteSub, resolveLibrary, browseDirectories, mediaIntake, mediaTool, probeLibrary, setDefaultPath, changePath, previewDraft, resolveName, clearDownloads, updateDownload, downloadItem, skipItem, preview, search,
    saveQb, testQb, qbStatus, loadQbLive, saveProxy, testProxy, fetchLogs, importConfig, checkForUpdates, checkForUpdatesIfDue, dismissUpdateReminder,
    previewExtraPaths, submitExtraItem, refreshExtrasStatus, deleteExtra, saveHardlinkConfig, updateExtraHardlink, linkExtraNow, uploadExtraSubs, fetchExtraSubs, deleteExtraSubs }
})

export interface SubDraft {
  id: string
  baseId: string
  path: string
  name: string
  url: string
  include: string
  exclude: string
  intervalMin: number
  maxPerCheck: number
  enabled: boolean
  libraryId: string
  savePath: string
  librarySeason: number | ''
  seriesName: string
  category: string
  tags: string
  customName: boolean
}
// 应用结果没有预览令牌；保留页面以 token 判断能否执行的状态。
type WithoutToken<T> = T & { token?: never }
export type MediaIntakeReport =
  | Json<paths['/api/media-library/preview']['post']>
  | WithoutToken<Json<paths['/api/media-library/apply']['post']>>
export type MediaToolReport =
  | Json<paths['/api/media-library/subtitles/preview' | '/api/media-library/rename/preview']['post']>
  | WithoutToken<Json<paths['/api/media-library/subtitles/apply' | '/api/media-library/rename/apply']['post']>>
export type PathInput = { name: string; root: string; layout: string }
type PublicPath = StateResponse['paths'][number]
export type LibraryPath = Pick<PublicPath, 'id' | 'name'> & Partial<Pick<PublicPath, 'root' | 'layout' | 'path' | 'isDefault'>>
export type SearchResponse = Json<paths['/api/search']['get']>
export type SearchShow = SearchResponse['results'][number]
export type SearchSubgroup = SearchShow['subgroups'][number]
