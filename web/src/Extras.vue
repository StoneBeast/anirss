<script setup lang="ts">
import { computed, ref } from 'vue'
import { fmtBytes, fmtSpeed, icon, relTime } from '../../app/www/ui.mjs'
import { etaText, extraDisplay, hardlinkSummary } from './extras-helpers'
import ExtraForm from './ExtraForm.vue'
import HardlinkSettingsModal from './HardlinkSettingsModal.vue'
import ExtraHardlinkModal from './ExtraHardlinkModal.vue'
import ExtraSubsModal from './ExtraSubsModal.vue'
import { useSession, type ExtraItem, type Snapshot } from './session'

const props = defineProps<{ data: Snapshot }>()
const session = useSession()
const creating = ref(false)
const editingGlobal = ref(false)
const editingHardlink = ref<ExtraItem>()
const managingSubsId = ref('')
const refreshing = ref(false)
const statusMessage = ref('')
const statusError = ref('')
const filter = ref<'all' | 'active' | 'history'>('all')

const deleteTarget = ref<{ item: ExtraItem; withTorrent: boolean }>()
const deleteDialog = ref<HTMLDialogElement>()
const deleteError = ref('')

const qbOk = computed(() => Boolean(props.data.qb.lastTest?.ok || props.data.qb.verifiedAt))

function rememberDetails(id: string, event: Event) {
  const el = event.currentTarget
  if (!(el instanceof HTMLDetailsElement) || !el.isConnected) return
  if (el.open) session.expandedExtras.add(id)
  else session.expandedExtras.delete(id)
}

function isActiveExtra(x: ExtraItem) {
  if (!x.ok) return false
  const progress = Number(x.qb?.progress) || 0
  return progress < 0.9999 && !/error|missing/i.test(x.qb?.state || '')
}

const activeCount = computed(() => props.data.extras.filter(isActiveExtra).length)
const historyCount = computed(() => props.data.extras.length - activeCount.value)
const visibleExtras = computed(() => {
  if (filter.value === 'active') return props.data.extras.filter(isActiveExtra)
  if (filter.value === 'history') return props.data.extras.filter(x => !isActiveExtra(x))
  return props.data.extras
})

function extraFacts(x: ExtraItem) {
  const qb = x.qb
  const { state } = extraDisplay(x)
  const h = x.hardlink
  const items: [string, string | undefined][] = [
    ['来源', x.source === 'file' ? '种子文件' : '磁力链接'],
    ['添加时间', relTime(x.createdAt)],
    ['下载目录', qb?.savePath || x.savePath || 'qB 默认路径'],
    [h?.lastDest ? '计划入库到' : '入库目录', h && h.destResolved !== h.lastDest ? (h.destResolved || h.dest) : ''],
    ['上次入库目录', h?.lastDest],
    ['分类', x.category],
    ['标签', x.tags],
    ['文件大小', qb?.size ? fmtBytes(qb.size) : ''],
    ['预计剩余', state === 'downloading' || state === 'forcedDL' ? etaText(qb?.eta) : '']
  ]
  return items.filter((entry): entry is [string, string] => Boolean(entry[1]))
}

async function refreshStatus() {
  if (refreshing.value) return
  refreshing.value = true
  statusMessage.value = ''
  statusError.value = ''
  try {
    const res = await session.refreshExtrasStatus()
    if (res.error) statusError.value = `刷新失败：${res.error}`
    else statusMessage.value = '补番状态已刷新'
  } catch (e) {
    statusError.value = e instanceof Error ? e.message : '刷新失败'
  } finally {
    refreshing.value = false
  }
}

async function copySource(x: ExtraItem) {
  statusMessage.value = ''
  statusError.value = ''
  const text = x.magnet || (x.hash ? `magnet:?xt=urn:btih:${x.hash}` : '')
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    statusMessage.value = '已复制磁力链接'
  } catch {
    statusError.value = '复制失败，请手动复制'
  }
}

function askDelete(item: ExtraItem, withTorrent: boolean) {
  deleteTarget.value = { item, withTorrent }
  deleteError.value = ''
  deleteDialog.value?.showModal()
}

function keptLinksHint(x?: ExtraItem) {
  if (x?.hardlink?.dest && (x.hardlink.linked || x.hardlink.existed)) {
    return `（已硬链接到「${x.hardlink.dest}」的文件不会被删除，仍会保留）`
  }
  return ''
}

async function confirmDelete() {
  if (!deleteTarget.value) return
  deleteError.value = ''
  const { item, withTorrent } = deleteTarget.value
  try {
    await session.deleteExtra(item.id, withTorrent)
    statusMessage.value = withTorrent ? '已删除 qB 任务和记录' : '已删除补番记录'
    statusError.value = ''
    deleteDialog.value?.close()
  } catch (e) {
    deleteError.value = e instanceof Error ? e.message : '删除失败'
  }
}

function onSubmitted(msg: string) {
  creating.value = false
  statusError.value = ''
  statusMessage.value = msg
}

function onGlobalSaved(msg: string) {
  editingGlobal.value = false
  statusError.value = ''
  statusMessage.value = msg
}

function onHardlinkSaved(msg: string) {
  editingHardlink.value = undefined
  statusError.value = ''
  statusMessage.value = msg
}

async function linkNow(x: ExtraItem) {
  statusMessage.value = ''
  statusError.value = ''
  try {
    const res = await session.linkExtraNow(x.id)
    const bits: string[] = []
    if (res.linked) bits.push(`新建 ${res.linked} 个`)
    if (res.existed) bits.push(`${res.existed} 个已存在`)
    if (res.conflicts) bits.push(`${res.conflicts} 个被占用`)
    const text = bits.length ? `硬链接完成：${bits.join('，')}` : ((typeof res.note === 'string' && res.note) || res.error || '硬链接完成')
    if (res.ok === false) statusError.value = text
    else statusMessage.value = text
  } catch (e) {
    statusError.value = e instanceof Error ? e.message : '硬链接失败'
  }
}
</script>

<template>
  <header class="page-head">
    <div class="page-heading">
      <span class="page-icon" v-html="icon('nav-extras', 21)"></span>
      <div>
        <h1 class="page-title">补番</h1>
        <p class="page-sub">支持磁力链接和种子文件，可在下载完成后自动入库。</p>
      </div>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" type="button" :disabled="session.busy" aria-haspopup="dialog" @click="creating = true">
        <span v-html="icon('plus')"></span>新增补番
      </button>
      <button class="btn extra-refresh" type="button" :disabled="refreshing || session.busy" aria-label="刷新状态" title="刷新状态" @click="refreshStatus">
        <span v-html="icon('refresh')"></span><span>{{ refreshing ? '刷新中…' : '刷新状态' }}</span>
      </button>
      <button class="btn" type="button" :disabled="session.busy" aria-haspopup="dialog" @click="editingGlobal = true">
        <span v-html="icon('nav-settings')"></span>全局入库设置
      </button>
    </div>
  </header>

  <div v-if="!qbOk" class="notice amber extra-notice">
    <span v-html="icon('alert')"></span>
    <div>还没有成功连接 qBittorrent，<RouterLink to="/connection">前往设置</RouterLink>。</div>
  </div>
  <p v-if="statusMessage" class="notice" role="status">{{ statusMessage }}</p>
  <p v-if="statusError" class="notice red" role="alert">{{ statusError }}</p>

  <div v-if="data.extras.length" class="toolbar">
    <div class="filters" role="group" aria-label="补番状态">
      <button class="filter" :class="{ active: filter === 'all' }" :aria-pressed="filter === 'all'" @click="filter = 'all'">
        全部 <span class="faint">{{ data.extras.length }}</span>
      </button>
      <button class="filter" :class="{ active: filter === 'active' }" :aria-pressed="filter === 'active'" @click="filter = 'active'">
        进行中 <span v-if="activeCount" class="faint">{{ activeCount }}</span>
      </button>
      <button class="filter" :class="{ active: filter === 'history' }" :aria-pressed="filter === 'history'" @click="filter = 'history'">
        历史记录 <span v-if="historyCount" class="faint">{{ historyCount }}</span>
      </button>
    </div>
  </div>

  <section class="extra-records" aria-labelledby="extra-records-title">
    <div class="section-head">
      <h2 id="extra-records-title">补番记录</h2>
      <span class="extra-count">{{ visibleExtras.length }} 条</span>
    </div>
    <div v-if="visibleExtras.length" class="extra-list">
      <article v-for="x in visibleExtras" :key="x.id" class="extra-card" :class="{ failed: !x.ok }" :data-key="x.id">
        <div class="extra-title-row">
          <h3 class="extra-name">{{ x.name }}</h3>
          <span v-if="x.episodeLabel" class="extra-episode">{{ x.episodeLabel }}</span>
        </div>
        <div class="extra-status">
          <span class="badge" :class="extraDisplay(x).badgeColor">{{ extraDisplay(x).badgeText }}</span>
          <div v-if="x.ok && x.qb && extraDisplay(x).pct < 100" class="extra-progress">
            <div class="progress" role="progressbar" aria-label="下载进度" :aria-valuenow="extraDisplay(x).pct">
              <span :style="{ width: extraDisplay(x).pct + '%' }"></span>
            </div>
            <span>{{ extraDisplay(x).pct }}%<template v-if="x.qb.dlspeed"> · {{ fmtSpeed(x.qb.dlspeed) }}</template></span>
          </div>
          <div v-if="hardlinkSummary(x)" class="extra-hl" :class="hardlinkSummary(x)?.cls">
            <span v-html="icon('link', 14)"></span>
            <span class="extra-hl-state">{{ hardlinkSummary(x)?.state }}</span>
          </div>
          <div v-if="x.error" class="sub-error"><span v-html="icon('alert', 12)"></span> {{ x.error }}</div>
        </div>
        <details :open="session.expandedExtras.has(x.id)"
          @toggle="rememberDetails(x.id, $event)"
          class="extra-disclosure extra-card-details" :id="'extra-details-' + x.id">
          <summary :aria-label="x.name + '的详情和操作'"><span class="detail-label">详情</span><span class="detail-chevron" v-html="icon('chevron-down', 14)"></span></summary>
          <div class="extra-disclosure-body">
            <dl class="extra-facts">
              <div v-for="[label, value] in extraFacts(x)" :key="label">
                <dt>{{ label }}</dt><dd>{{ value }}</dd>
              </div>
            </dl>
            <div class="extra-actions">
              <button class="btn btn-sm" type="button" :disabled="session.busy" @click="managingSubsId = x.id">
                <span v-html="icon('upload', 14)"></span>字幕管理
                <span v-if="x.subs?.length" class="subtitle-count" :aria-label="x.subs.length + ' 个外挂字幕'">{{ x.subs.length }}</span>
              </button>
              <button v-if="x.ok" class="btn btn-sm" type="button" :disabled="session.busy" @click="editingHardlink = x">
                <span v-html="icon('edit', 14)"></span>入库设置
              </button>
              <button v-if="x.hardlink?.dest && x.hardlink.enabled !== false" class="btn btn-sm" type="button" :disabled="session.busy" @click="linkNow(x)">
                <span v-html="icon('link', 14)"></span>立即入库
              </button>
              <button v-if="x.magnet || x.hash" class="btn btn-sm" type="button" @click="copySource(x)">
                <span v-html="icon('copy', 14)"></span>复制磁力链接
              </button>
            </div>
            <div class="extra-actions extra-danger-actions">
              <button class="btn btn-sm btn-ghost" type="button" :disabled="session.busy" @click="askDelete(x, false)">
                <span v-html="icon('trash', 14)"></span>仅删除记录
              </button>
              <button v-if="x.ok" class="btn btn-sm btn-danger" type="button" :disabled="session.busy" @click="askDelete(x, true)">
                <span v-html="icon('x', 14)"></span>删除任务和文件
              </button>
            </div>
          </div>
        </details>
      </article>
    </div>
    <div v-else class="extra-empty">
      <span v-html="icon('nav-downloads', 28)"></span>
      <p>{{ data.extras.length ? '当前筛选下没有补番记录' : '还没有补番记录' }}</p>
    </div>
  </section>

  <ExtraForm v-if="creating" :data="data" @close="creating = false" @submitted="onSubmitted" />
  <HardlinkSettingsModal v-if="editingGlobal" :config="data.hardlink" @close="editingGlobal = false" @saved="onGlobalSaved" />
  <ExtraHardlinkModal v-if="editingHardlink" :extra="editingHardlink" :mirror-mode="data.hardlink?.mode === 'mirror'"
    @close="editingHardlink = undefined" @saved="onHardlinkSaved" />
  <ExtraSubsModal v-if="managingSubsId" :extra-id="managingSubsId" @close="managingSubsId = ''" />

  <dialog ref="deleteDialog" class="modal sm" aria-labelledby="delete-extra-title"
    @close="deleteTarget = undefined; deleteError = ''" @cancel="session.busy && $event.preventDefault()">
    <div class="modal-head">
      <h2 class="modal-title" id="delete-extra-title">{{ deleteTarget?.withTorrent ? '删除 qB 任务' : '删除补番记录' }}</h2>
    </div>
    <div class="modal-body">
      <template v-if="deleteTarget?.withTorrent">
        确定删除「{{ deleteTarget.item.name }}」的 qBittorrent 任务（包含已下载文件）并移除记录吗？{{ keptLinksHint(deleteTarget.item) }}
      </template>
      <template v-else-if="deleteTarget">
        只删除「{{ deleteTarget.item.name }}」的补番记录，qBittorrent 里的任务会保留。{{ keptLinksHint(deleteTarget.item) }}
      </template>
      <p v-if="deleteError" class="notice red" role="alert" style="margin-top:10px">{{ deleteError }}</p>
    </div>
    <div class="modal-foot">
      <button class="btn" type="button" autofocus :disabled="session.busy" @click="deleteDialog?.close()">取消</button>
      <button class="btn btn-danger" type="button" :disabled="session.busy" @click="confirmDelete">
        {{ deleteTarget?.withTorrent ? '删除任务和文件' : '删除记录' }}
      </button>
    </div>
  </dialog>
</template>

<style scoped>
.extra-records .extra-card {
  padding: 16px;
  box-shadow: none;
  border-radius: 14px;
}
.extra-card:has(details[open]) { border-color: var(--surface-edge); }
.extra-card .extra-title-row { gap: 6px 10px; padding-inline-end: 76px; min-height: 26px; }
.extra-name { min-width: 0; font-size: 15px; line-height: 1.5; }
.extra-episode { font-variant-numeric: tabular-nums; }
.extra-card .extra-status {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; margin-top: 10px;
}
.extra-status .badge { display: inline-flex; align-items: center; gap: 6px; border-radius: 20px; padding: 4px 9px; }
.extra-status .badge::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.extra-progress { flex: 1 1 200px; min-width: 0; font-size: 12px; }
.extra-progress .progress { height: 6px; max-width: 280px; background: var(--panel-2); }
.extra-hl > span:first-child, .detail-chevron { display: inline-flex; }
.extra-status .sub-error { width: 100%; margin: 0; overflow-wrap: anywhere; }
.extra-card-details > summary { inset: 12px 12px auto auto; gap: 4px; min-height: 32px; border-radius: 8px; }
.extra-card-details[open] > summary { color: var(--accent); background: var(--accent-soft); }
.extra-card-details[open] .detail-chevron { transform: rotate(180deg); }
.extra-card-details .extra-facts {
  background: color-mix(in srgb, var(--panel-2) 60%, var(--panel));
  padding: 12px 14px; border-radius: 10px; gap: 12px 18px;
}
.extra-facts dd { margin-top: 3px; line-height: 1.5; }
.extra-actions .btn { min-height: 34px; border-radius: 9px; }
.subtitle-count { font-variant-numeric: tabular-nums; color: var(--accent); }
.extra-danger-actions { justify-content: flex-end; border-top: 1px solid var(--line-soft); padding-top: 10px; margin-top: 12px; }
.extra-danger-actions .btn-danger { background: transparent; color: var(--red); border-color: transparent; }
.extra-danger-actions .btn-danger:hover { background: color-mix(in srgb, var(--red) 10%, transparent); }
@media (max-width: 640px) {
  .extra-records .extra-card { padding: 12px; }
  .extra-card-details > summary { inset: 9px 7px auto auto; }
  .extra-actions { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 132px), 1fr)); }
  .extra-actions .btn { min-height: 40px; justify-content: center; }
  .extra-status .extra-progress { flex-basis: 100%; order: 1; }
}
</style>
