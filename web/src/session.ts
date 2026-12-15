import { defineStore } from 'pinia'
import { ref } from 'vue'

interface Auth {
  initialized: boolean
  authenticated: boolean
  csrfToken?: string
  corrupt?: boolean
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
}
export type QbInput = Omit<QbConfig, 'hasPassword'> & { password: string; clearPassword: boolean }
interface ProxyConfig {
  enabled: boolean
  type: 'http' | 'https' | 'socks5'
  host: string
  port: number
  username: string
  hasPassword: boolean
  noProxy: string
  skipTlsVerify: boolean
}
export type ProxyInput = Omit<ProxyConfig, 'hasPassword'> & { password: string; clearPassword: boolean }
export interface Snapshot {
  proxy: ProxyConfig
  qb: QbConfig & { verifiedAt?: number }
  bases: Site[]
  paths: LibraryPath[]
  stats: { subs: number; enabled: number; downloadsToday: number; downloadsTotal: number; due: number; failed: number; pending: number }
  extras: { seriesName?: string; ok: boolean; qb?: { state?: string; progress?: number } }[]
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
}

export const useSession = defineStore('session', () => {
  const auth = ref<Auth>()
  const data = ref<Snapshot>()
  const busy = ref(false)
  const error = ref('')

  async function request<T>(path: string, body?: object, method = body ? 'POST' : 'GET', signal?: AbortSignal): Promise<T> {
    const headers = new Headers()
    if (body) {
      headers.set('Content-Type', 'application/json')
      if (auth.value?.csrfToken) headers.set('X-CSRF-Token', auth.value.csrfToken)
    }
    const res = await fetch('./api/' + path, {
      headers, method, signal, cache: 'no-store',
      body: JSON.stringify(body)
    })
    if (res.status === 401 || res.status === 503) {
      data.value = undefined
      auth.value = { initialized: true, authenticated: false }
    }
    const result = await res.json()
    if (!res.ok) throw new Error(result.error || '请求失败')
    return result
  }

  async function sync(action?: 'setup' | 'login' | 'logout', credentials?: object) {
    if (busy.value) return
    busy.value = true
    error.value = ''
    try {
      if (action) await request('auth/' + action, credentials ?? {})
      if (action === 'logout') {
        checkMessage.value = ''
        data.value = undefined
        auth.value = undefined
      }
      auth.value = await request<Auth>('auth/status')
      data.value = auth.value.authenticated ? await request<Snapshot>('state') : undefined
    } catch (e) {
      error.value = e instanceof Error ? e.message : '无法连接服务'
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
  function resolveLibrary(context: { libraryId: string; seriesName: string; name: string; season: number | '' }, signal: AbortSignal) {
    return request<{ import: { path?: string; error?: string } }>('media-library/resolve', context, 'POST', signal)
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
  function qbStatus(signal: AbortSignal) {
    return request<{ ok: true; version: string } | { ok: false; error: string }>(
      'qb/status?force=1', undefined, 'GET', signal)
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
    return request<{ ok: boolean; status: number; durationMs: number }>('proxy/test', {
      ...input, useSavedPassword: !input.clearPassword, url: 'https://mikanime.tv/'
    }, 'POST', signal)
  }
  return { auth, data, busy, error, sync, setEnabled, saveSub, refreshMeta, checkMessage, checkSub, deleteSub, resolveLibrary, probeLibrary, setDefaultPath, changePath, previewDraft, resolveName, clearDownloads, updateDownload, downloadItem, skipItem, preview, search,
    saveQb, testQb, qbStatus, saveProxy, testProxy }
})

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
  pending?: boolean
  results: SearchShow[]
}
