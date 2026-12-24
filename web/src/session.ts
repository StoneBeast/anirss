import type { newExtraDraft } from './extras-helpers'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

export interface AuthSecurity {
  username: string
  initialized: boolean
  activeSessions: number
  hasRecoveryCode: boolean
  recoveryCodeMask?: string
  recoveryCodePrompt?: boolean
  canGenerateRecoveryCodeWithoutPassword?: boolean
  bypass: { enabled: boolean; allowlist: string[] }
  trustedProxies: string[]
  envTrustedProxies: string[]
  currentClientIp: string
  currentPeerIp?: string
  viaTrustedProxy: boolean
}
export interface Auth {
  initialized: boolean
  authenticated: boolean
  username?: string
  sessionType?: string
  csrfToken?: string
  corrupt?: boolean
  error?: string
  bypassEligible?: boolean
  bypassPaused?: boolean
  currentClientIp?: string
  security?: AuthSecurity
}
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
export interface Site { id: string; name: string; url: string; note?: string }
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
interface QbConfig {
  baseUrl: string
  username: string
  skipTlsVerify: boolean
  hasPassword: boolean
  verifiedAt?: number
  lastTest?: { ok: boolean; version?: string; webapi?: string; defaultSavePath?: string; error?: string; at?: number } | null
}
export type QbInput = Omit<QbConfig, 'hasPassword' | 'verifiedAt' | 'lastTest'> & { password: string; clearPassword: boolean }
export const proxyScopes = {
  rss: 'RSS 订阅', search: '番剧搜索', metadata: '番剧信息', images: '图片资源',
  torrents: '种子下载', subtitles: '字幕下载', updates: '软件更新'
} as const
export type ProxyScope = keyof typeof proxyScopes
interface ProxyConfig {
  scopes?: ProxyScope[]
  enabled: boolean
  type: 'http' | 'https' | 'socks5'
  host: string
  port: number
  username: string
  hasPassword: boolean
  noProxy: string
  skipTlsVerify: boolean
  configured?: boolean
  label?: string
}
export type ProxyInput = Omit<ProxyConfig, 'hasPassword' | 'configured' | 'label'> & { password: string; clearPassword: boolean }
export interface LogEntry { at: number; level: string; msg: string }
export interface UpdateResult {
  updateAvailable?: boolean
  latestVersion?: string
  releaseUrl?: string
  error?: string
}
export interface HardlinkConfig {
  mode: 'season' | 'mirror'
  videoExts: string
  subExts: string
  excludeDirs: string
  excludeTags: string
  includeFonts: boolean
  stripRoot: boolean
  renamePattern: string
  defaultDest: string
}
export interface ExtraSubFile { name: string; label?: string; size: number; at: number }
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
export interface ExtraHardlink {
  dest: string
  layout: string
  destResolved: string
  lastDest: string
  season: number
  enabled: boolean
  rename: boolean
  offset: number
  subOffset: number | null
  done: boolean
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
export interface ExtraItem {
  id: string
  name: string
  source: 'magnet' | 'file'
  magnet?: string
  hash?: string
  fileName?: string
  savePath?: string
  libraryId?: string
  seriesName?: string
  category?: string
  tags?: string
  paused?: boolean
  ok: boolean
  error?: string
  createdAt: number
  subs?: ExtraSubFile[]
  episode?: number | null
  episodeLabel?: string
  episodeKind?: string
  qb?: ExtraQbInfo | null
  hardlink?: ExtraHardlink | null
}
export interface QbLiveTorrent {
  name: string
  progress?: number
  dlspeed?: number
  upspeed?: number
  state?: string
}
export type QbLiveStatus =
  | { ok: true; at?: number; version: string; webapi?: string; dlSpeed?: number; upSpeed?: number; active?: QbLiveTorrent[] }
  | { ok: false; at?: number; error: string }
export interface ExtraPreviewEntry {
  name: string
  savePath?: string
  destResolved?: string
  error?: string
}
export interface Snapshot {
  app: { name: string; version: string; startedAt?: number; serverTime?: number; dataDir?: string; revision?: number }
  proxy: ProxyConfig
  qb: QbConfig
  hardlink?: HardlinkConfig
  bases: Site[]
  paths: LibraryPath[]
  stats: { subs: number; enabled: number; downloadsToday: number; downloadsTotal: number; due: number; failed: number; pending: number }
  extras: ExtraItem[]
  subs: (SubInput & {
    id: string
    nextCheckAt?: number
    totalDownloads: number
    lastCheck?: { ok: boolean; at: number; error?: string; newCount?: number; downloaded?: number } | null
    checking: boolean
    queued: boolean
    needsSeed: boolean
    seenCount: number
    savePath: string
    seriesName: string
    librarySeason: number
    libraryId: string
    category: string
    tags: string
    meta?: { title?: string; hasCover?: boolean; airWeekday?: string; episodes?: string | number; fetchedAt?: number; homeUrl?: string; bgmUrl?: string }
  })[]
  downloads: {
    id: string; title: string; createdAt: number; status: string; episodeLabel?: string; savePath?: string
    subName?: string; mode?: string; error?: string; dedupe?: boolean
  }[]
  logs: LogEntry[]
}

export const useSession = defineStore('session', () => {
  const auth = ref<Auth>()
  const data = ref<Snapshot>()
  const busy = ref(false)
  const error = ref('')
  const authEpoch = ref(0)
  const securityError = ref('')
  const recoveryModal = ref<RecoveryModalState>()
  const DISMISSED_UPDATE_KEY = 'anirss-next.dismissed-update'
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
  let pollingState = false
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
    request<Auth>('auth/status').then(st => {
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
    if (foreground) stateRevision++
    if (epoch !== authEpoch.value) throw new Error('会话已变更，请刷新后重试')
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
        auth.value = await request<Auth>('auth/status')
        return
      }
      if (action) {
        await request('auth/' + action, credentials ?? {})
        authEpoch.value++
      }
      let status = await request<Auth>('auth/status')
      if (!action && !status.corrupt && status.initialized && !status.authenticated && status.bypassEligible && !status.bypassPaused) {
        auth.value = status
        try {
          await request('auth/bypass', {})
          authEpoch.value++
          status = await request<Auth>('auth/status')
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
    if (!auth.value?.authenticated || busy.value || pollingState) return
    const epoch = authEpoch.value
    const revision = stateRevision
    pollingState = true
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
      pollingState = false
    }
  }
  async function loadSecurity() {
    if (!auth.value?.authenticated) return
    const epoch = authEpoch.value
    securityError.value = ''
    try {
      const { security } = await request<{ security: AuthSecurity }>('auth/security')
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
      const res = await request<{ username: string; sessionType: string; csrfToken: string; security: AuthSecurity }>(
        'auth/password', input, 'PUT')
      authEpoch.value++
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
    const res = await request<{ recoveryCode: string; security: AuthSecurity }>('auth/recovery-code', body)
    if (auth.value) auth.value = { ...auth.value, security: res.security }
    return res
  }

  async function recoverPassword(recoveryCode: string, newPassword: string) {
    await request('auth/recover', { recoveryCode, newPassword })
    auth.value = await request<Auth>('auth/status')
  }

  async function updateSecurity(input: { bypassEnabled: boolean; bypassAllowlist: string; trustedProxies: string; currentPassword: string }) {
    if (busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      const res = await request<{ security: AuthSecurity }>('auth/security', input, 'PUT')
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
      auth.value = await request<Auth>('auth/status')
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
      const { sub } = await request<{ sub: Snapshot['subs'][number] }>('subs/' + encodeURIComponent(id) + '/meta', {})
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
      const result = original
        ? await request<{ warning?: string }>('subs/' + encodeURIComponent(original.id),
          payload, 'PUT')
        : await request<{ warning?: string }>('subs', payload)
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
    return request<{
      feedTitle: string
      total: number
      matched: number
      truncated: boolean
      items: { title: string; matched: boolean; reason: string; pubDate: number; size: number; downloadable: boolean }[]
    }>('preview', { url, include, exclude }, 'POST', signal)
  }
  const checkMessage = ref('')
  async function checkSub(id?: string, existing = false) {
    if (!data.value || busy.value) return
    busy.value = true
    error.value = checkMessage.value = ''
    try {
      if (id) {
        const result = await request<{
          newCount: number; downloaded: number; duplicates: number; skippedCount: number; failed: number
        }>('subs/' + encodeURIComponent(id) + (existing ? '/download-existing' : '/check'), { includeExisting: true })
        const duplicates = result.duplicates || 0
        checkMessage.value = [
          '检查完成，新增 ' + result.newCount + ' 条', '提交 ' + (result.downloaded - duplicates) + ' 条',
          duplicates && '重复 ' + duplicates + ' 条',
          result.skippedCount && '手动跳过 ' + result.skippedCount + ' 条',
          result.failed && '失败 ' + result.failed + ' 条'
        ].filter(Boolean).join('，')
      } else {
        const r = await request<{ started: number; total: number }>('check-all', {})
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
    return request<{ root?: string; import: { path?: string; folders?: string[]; error?: string } }>('media-library/resolve', context, 'POST', signal)
  }
  function browseDirectories(path: string, signal?: AbortSignal) {
    return request<{
      current: string
      parent: string | null
      authorized?: boolean
      directories: { name: string; path: string }[]
    }>('media-library/directories', { path }, 'POST', signal)
  }
  function mediaIntake(action: 'preview' | 'apply', body: object) {
    return request<MediaIntakeReport>('media-library/' + action, body)
  }
  function mediaTool(mode: 'subtitles' | 'rename', action: 'preview' | 'apply', body: object, signal?: AbortSignal) {
    return request<MediaToolReport>('media-library/' + mode + '/' + action, body, 'POST', signal)
  }
  function probeLibrary(root: string) {
    return request<{ probe: { exists: boolean; writable: boolean; message: string } }>(
      'hardlink/probe?path=' + encodeURIComponent(root))
  }
  async function setDefaultPath(libraryId: string) {
    if (busy.value || !data.value) return
    busy.value = true
    error.value = ''
    try {
      const saved = await request<{ libraryId: string }>('paths/default-download', { libraryId }, 'PUT')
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
    return request<{ name: string }>('resolve', { url }, 'POST', signal)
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
      const response = await request<{ ok: boolean; record: { error?: string } }>(
        'downloads/' + encodeURIComponent(id) + '/' + action, {})
      data.value = await request<Snapshot>('state')
      if (!response.ok) throw new Error(response.record.error || '重试失败')
      return action === 'retry' ? '已重新提交到 qBittorrent' : '已允许重新下载该条目（下次检查会重新提交）'
    } catch (e) {
      error.value = e instanceof Error ? e.message : '操作失败'
    } finally {
      busy.value = false
    }
  }
  async function downloadItem(id: string, key: string, force: boolean) {
    const { record } = await request<{ record: { status: string; error?: string } }>(
      'subs/' + encodeURIComponent(id) + '/download', { key, force })
    if (record.status === 'duplicate') return '相同地址已经提交过，已跳过'
    if (record.status !== 'ok') throw new Error(record.error || '下载失败')
    return force ? '已忽略下载记录，重新提交到 qBittorrent' : '已提交到 qBittorrent'
  }
  function skipItem(id: string, key: string, skipped: boolean) {
    return request<{ item: { skipped: boolean; seen: boolean } }>(
      'subs/' + encodeURIComponent(id) + '/skip-item', { key, skipped }, 'PUT')
  }
  function preview(id: string, signal: AbortSignal) {
    return request<{
      total: number
      matched: number
      truncated: boolean
      feedTitle: string
      fetchedAt: number
      newCount: number
      items: {
        key: string; title: string; matched: boolean; skipped: boolean; seen: boolean
        downloadable: boolean; downloaded: boolean; reason: string; episodeLabel: string
        link: string; pubDate: number; size: number; torrentUrl: string
      }[]
    }>('subs/' + encodeURIComponent(id) + '/preview', {}, 'POST', signal)
  }
  function search(q: string, baseId: string, signal: AbortSignal, phase: 'core' | 'full' = 'core') {
    const params = new URLSearchParams({ q, baseId, phase })
    return request<SearchResponse>('search?' + params, undefined, 'GET', signal)
  }
  async function saveQb(input: QbInput) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    try {
      const { qb } = await request<{ qb: QbConfig & { passwordCleared: boolean } }>('qb/config', input, 'PUT')
      clearQbLive()
      data.value.qb = qb
      return qb
    } finally {
      busy.value = false
    }
  }
  async function testQb(input: QbInput, signal: AbortSignal) {
    const current = data.value
    const result = await request<{ version: string; webapi: string; defaultSavePath: string }>(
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
    return request<{ entries: ExtraPreviewEntry[] }>('extras/preview-paths', body, 'POST', signal)
  }
  function submitExtraItem(isFile: boolean, body: object) {
    return request<{ ok: boolean; extra: ExtraItem }>(isFile ? 'extras/upload' : 'extras', body)
  }
  async function refreshExtrasStatus() {
    if (!data.value) return { ok: false, error: '未就绪' }
    const epoch = authEpoch.value
    const result = await request<{ ok: boolean; error?: string; extras?: ExtraItem[] }>('extras/status', {})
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
      const { hardlink } = await request<{ ok: boolean; hardlink: HardlinkConfig }>('hardlink', payload, 'PUT')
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
      const res = await request<{ ok: boolean; result: { ok?: boolean; linked?: number; existed?: number; conflicts?: number; note?: string; error?: string } }>(
        'extras/' + encodeURIComponent(id) + '/hardlink', {})
      data.value = await request<Snapshot>('state')
      return res.result
    } finally {
      busy.value = false
    }
  }
  async function uploadExtraSubs(id: string, files: { name: string; data: string }[], label: string) {
    const res = await request<{ added?: { name: string }[]; skipped?: { name: string; reason?: string }[]; link?: { linked?: number; copied?: number; existed?: number; conflicts?: number; error?: string } }>(
      'extras/' + encodeURIComponent(id) + '/subs/upload', { files, label })
    if (data.value) data.value = await request<Snapshot>('state')
    return res
  }
  async function fetchExtraSubs(id: string, url: string, label: string) {
    const res = await request<{ added?: { name: string }[]; skipped?: { name: string; reason?: string }[]; link?: { linked?: number; copied?: number; existed?: number; conflicts?: number; error?: string } }>(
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
      const { proxy } = await request<{ proxy: ProxyConfig & { passwordCleared: boolean } }>('proxy', input, 'PUT')
      data.value.proxy = proxy
      return proxy
    } finally {
      busy.value = false
    }
  }
  function testProxy(input: ProxyInput, signal: AbortSignal) {
    return request<{ ok: boolean; status: number; durationMs: number; url?: string; bytes?: number; proxy?: { label?: string }; error?: string }>('proxy/test', {
      ...input, useSavedPassword: !input.clearPassword, url: 'https://mikanime.tv/'
    }, 'POST', signal)
  }
  function fetchLogs() {
    return request<{ logs: LogEntry[] }>('logs')
  }
  async function importConfig(payload: unknown) {
    if (!data.value || busy.value) throw new Error('请稍后重试')
    busy.value = true
    error.value = ''
    try {
      const result = await request<{
        imported: { qb?: number; proxy?: number }
        totals: { paths: number; subs: number; extras: number }
      }>('import', payload as object)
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
      const result = await request<UpdateResult>('updates/check', {})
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
export interface MediaIntakeRow {
  source: string
  target: string
  kind: 'video' | 'sub' | 'font'
  status: 'ready' | 'linked' | 'existing' | 'conflict' | 'blocked' | 'failed'
  reason?: string
}
export interface MediaIntakeReport {
  source: string
  library: string
  seriesFolder: string
  seasonFolder: string
  folders: string[]
  destRoot: string
  scanned: number
  skipped: number
  unmatchedSubtitles: number
  rows: MediaIntakeRow[]
  token?: string
}
export interface MediaToolRow {
  source: string
  target?: string
  status: 'ready' | 'done' | 'skipped' | 'conflict' | 'failed'
  reason?: string
}
export interface MediaToolReport {
  directory: string
  rows: MediaToolRow[]
  token?: string
}
export type PathInput = { name: string; root: string; layout: string }
export type LibraryPath = Partial<PathInput> & { id: string; name: string; path?: string; isDefault?: boolean }
export interface SearchSubgroup {
  id: string
  name: string
  episodeCount?: number
  episodeText?: string
  matched?: number
  countSource?: string
  batch?: boolean
  sizeMin?: number
  sizeMax?: number
  batchSize?: number
  batchLabel?: string
  sampleTitle?: string
  rssUrl?: string
}
export interface SearchShow {
  bangumiId: string
  cover?: string
  homeUrl?: string
  title: string
  airWeekday?: string
  episodes?: string
  episodeTotal?: number
  matched?: number
  hitCount?: number
  fromWorks?: boolean
  subgroups: SearchSubgroup[]
}
export interface SearchResponse {
  query: string
  baseId: string
  baseName?: string
  totalEpisodes: number
  partial?: boolean
  homePending?: boolean
  enriched?: boolean
  pending?: boolean
  results: SearchShow[]
}
