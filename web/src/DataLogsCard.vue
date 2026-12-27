<script setup lang="ts">
import { computed, ref } from 'vue'
import { icon } from '../../app/www/ui.mjs'
import { useSession, type LogEntry, type Snapshot } from './session'

const emit = defineEmits<{ imported: [qb: boolean, proxy: boolean] }>()
const props = defineProps<{ data: Snapshot }>()
const session = useSession()
const fileInput = ref<HTMLInputElement>()
const confirmDialog = ref<HTMLDialogElement>()
const pendingFileName = ref('')
const pendingPayload = ref<unknown>()
const importMessage = ref('')
const importError = ref('')
const importDialogError = ref('')
const fetchedLogs = ref<Snapshot['logs']>()
const loadingLogs = ref(false)
const logsError = ref('')

// 旧 Store 的日志可能含非标准条目。只在显示层筛出可渲染的记录，原始响应保持不变。
function isLogEntry(value: unknown): value is LogEntry {
  return typeof value === 'object' && value !== null &&
    'at' in value && typeof value.at === 'number' &&
    'level' in value && typeof value.level === 'string' &&
    'msg' in value && typeof value.msg === 'string'
}
const logs = computed(() => (fetchedLogs.value ?? props.data.logs ?? []).slice(0, 80).filter(isLogEntry))

const clockFmt = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })
function fmtClock(ts: number) {
  try {
    return clockFmt.format(new Date(Number(ts)))
  } catch {
    return ''
  }
}

function triggerImport() {
  importMessage.value = ''
  importError.value = ''
  fileInput.value?.click()
}

async function onFileSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  importMessage.value = ''
  importError.value = ''
  try {
    const parsed = JSON.parse(await file.text())
    pendingFileName.value = file.name
    pendingPayload.value = parsed
    importDialogError.value = ''
    confirmDialog.value?.showModal()
  } catch (e) {
    importError.value = '不是有效的 JSON 文件：' + (e instanceof Error ? e.message : '解析失败')
  }
}

async function confirmImport() {
  if (!pendingPayload.value) return
  importDialogError.value = ''
  try {
    const r = await session.importConfig(pendingPayload.value)
    emit('imported', Boolean(r.imported.qb), Boolean(r.imported.proxy))
    const t = r.totals || {}
    importMessage.value = `已导入：路径 ${t.paths || 0}、追番 ${t.subs || 0}、补番 ${t.extras || 0}`
    pendingPayload.value = undefined
    pendingFileName.value = ''
    fetchedLogs.value = undefined
    confirmDialog.value?.close()
  } catch (e) {
    importDialogError.value = e instanceof Error ? e.message : '导入失败'
  }
}

async function refreshLogs() {
  if (loadingLogs.value) return
  loadingLogs.value = true
  logsError.value = ''
  try {
    const { logs: list } = await session.fetchLogs()
    fetchedLogs.value = list
  } catch (e) {
    logsError.value = e instanceof Error ? e.message : '读取日志失败'
  } finally {
    loadingLogs.value = false
  }
}
</script>

<template>
  <div class="card">
    <div class="card-head">
      <div>
        <div class="card-title">数据与日志</div>
      </div>
      <div class="row-actions">
        <a class="btn btn-sm" href="./api/export" download>
          <span v-html="icon('download')"></span>导出配置
        </a>
        <button class="btn btn-sm btn-ghost" type="button" :disabled="session.busy" @click="triggerImport">
          <span v-html="icon('upload')"></span>导入配置
        </button>
        <input ref="fileInput" type="file" id="import-file" accept="application/json,.json" class="hidden" @change="onFileSelected">
      </div>
    </div>
    <div class="card-body" style="padding-top:12px">
      <p v-if="importMessage" class="notice" role="status" style="margin-bottom:12px">{{ importMessage }}</p>
      <p v-if="importError" class="notice red" role="alert" style="margin-bottom:12px">{{ importError }}</p>
      <div class="kv-row"><span>数据目录</span><span class="mono">{{ data.app?.dataDir || '—' }}</span></div>
      <div class="kv-row"><span>追番 / 下载</span><span>{{ data.stats.subs }} / {{ data.stats.downloadsTotal }}</span></div>
      <details class="logs-details" style="margin-top:14px">
        <summary>查看运行日志（最近 {{ Math.min(logs.length, 30) }} 条）</summary>
        <div style="margin:8px 0">
          <button class="btn btn-sm btn-ghost" type="button" :disabled="loadingLogs" @click="refreshLogs">
            <span v-html="icon('refresh', 13)"></span>{{ loadingLogs ? '刷新中…' : '刷新日志' }}
          </button>
        </div>
        <p v-if="logsError" class="notice red" role="alert">{{ logsError }}</p>
        <div class="log-list">
          <template v-if="logs.length">
            <div v-for="(l, idx) in logs.slice(0, 30)" :key="l.at + '-' + idx" class="log-row">
              <span class="log-time">{{ fmtClock(l.at) }}</span>
              <span class="log-level" :class="l.level">{{ l.level }}</span>
              <span class="log-msg">{{ l.msg }}</span>
            </div>
          </template>
          <div v-else class="qb-empty">暂无日志</div>
        </div>
      </details>
    </div>
  </div>

  <dialog ref="confirmDialog" class="modal sm" aria-labelledby="import-title"
    @close="pendingPayload = undefined; importDialogError = ''"
    @cancel="session.busy && $event.preventDefault()">
    <div class="modal-head"><h2 class="modal-title" id="import-title">导入配置</h2></div>
    <div class="modal-body">
      <p style="margin:0;white-space:pre-line">会用「{{ pendingFileName }}」里的内容覆盖当前的媒体库预设、追番、补番记录和硬链接设置（{{ data.subs.length }} 个追番 → 导入文件的条数）。
站点为应用内置（蜜柑计划 / 蜜柑计划(境外)），不受导入影响。建议先导出当前的配置作为备份。</p>
      <p v-if="importDialogError" class="notice red" role="alert" style="margin-top:12px">{{ importDialogError }}</p>
    </div>
    <div class="modal-foot">
      <button class="btn" type="button" autofocus :disabled="session.busy" @click="confirmDialog?.close()">取消</button>
      <button class="btn btn-danger" type="button" :disabled="session.busy" @click="confirmImport">覆盖导入</button>
    </div>
  </dialog>
</template>
