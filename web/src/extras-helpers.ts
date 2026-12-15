import type { ExtraItem } from './session'

const STATE_MAP: Record<string, string> = {
  downloading: '下载中',
  stalledDL: '等待下载',
  metaDL: '获取元数据',
  forcedDL: '下载中',
  uploading: '做种中',
  stalledUP: '做种中',
  forcedUP: '做种中',
  pausedDL: '已暂停',
  pausedUP: '已暂停',
  stoppedDL: '已暂停',
  stoppedUP: '已暂停',
  queuedDL: '排队中',
  queuedUP: '排队中',
  checkingDL: '校验中',
  checkingUP: '校验中',
  checkingResumeData: '校验中',
  allocating: '分配空间',
  moving: '移动中',
  error: '出错',
  missingFiles: '文件缺失'
}

export function qbStateText(state?: string) {
  return (state && STATE_MAP[state]) || state || '已提交'
}

export function qbStateBadge(state?: string) {
  if (!state) return 'blue'
  if (/error|missing/i.test(state)) return 'red'
  if (/paused|stopped/i.test(state)) return 'gray'
  if (/upload|stall.*UP/i.test(state)) return 'green'
  return 'blue'
}

export function etaText(eta?: number) {
  const n = Number(eta)
  if (!Number.isFinite(n) || n <= 0) return '—'
  if (n > 86400) return '>1 天'
  const h = Math.floor(n / 3600)
  const m = Math.floor((n % 3600) / 60)
  if (h) return `${h} 小时 ${m} 分`
  if (m) return `${m} 分`
  return `${n} 秒`
}

export function extraDisplay(x: ExtraItem) {
  const qb = x.qb
  const progress = Number(qb?.progress) || 0
  const pct = Math.max(0, Math.min(progress >= 0.9999 ? 100 : 99, Math.round(progress * 100)))
  const state = qb?.state || (x.paused ? 'pausedDL' : '')
  const badgeColor = x.ok ? qbStateBadge(state) : 'red'
  const badgeText = x.ok ? qbStateText(state) : '提交失败'
  return { pct, state, badgeColor, badgeText }
}

export function hardlinkSummary(x: ExtraItem) {
  const h = x.hardlink
  if (!h || !h.dest) return null
  let cls = ''
  let state = '下载后自动入库'
  if (h.enabled === false) {
    state = '入库已关闭'
  } else if (h.error && !/等待下载完成/.test(h.error)) {
    cls = h.done ? 'warn' : 'bad'
    state = h.error
  } else if (h.done) {
    const counts = [h.videos && `${h.videos} 集`, h.subs && `${h.subs} 份字幕`].filter(Boolean)
    const available = h.linked || h.existed
    cls = h.conflicts ? 'warn' : (available ? 'ok' : '')
    state = available ? `已入库${counts.length ? ` · ${counts.join(' / ')}` : ''}` : '没有新增入库文件'
    if (h.conflicts) state += ` · ${h.conflicts} 个同名冲突`
  } else if (Number(x.qb?.progress) >= 0.9999) {
    state = '等待入库'
  }
  return { cls, state }
}

export function readFileBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || '').replace(/^data:[^,]+,/, ''))
    reader.onerror = () => reject(new Error(`读取文件失败：${file.name}`))
    reader.readAsDataURL(file)
  })
}

export function newExtraDraft(downloadLibraryId: string, hardlinkDest: string) {
  return {
    magnetsText: '',
    selectedFiles: [] as File[],
    taskName: '',
    downloadLibraryId,
    savePath: '',
    downloadFolder: '',
    category: '',
    tags: '',
    paused: false,
    hardlinkEnabled: true,
    libraryId: '',
    seriesName: '',
    season: 1 as number | string,
    batchSeasons: {} as Record<string, string>,
    hardlinkDest,
    rename: false,
    voffset: 0 as number | string,
    soffset: '' as number | string,
    sections: [] as string[]
  }
}
