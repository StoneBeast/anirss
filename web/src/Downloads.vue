<script setup lang="ts">
import { computed, ref } from 'vue'
import { fmtDate, icon } from '../../app/www/ui.mjs'
import { useSession, type Snapshot } from './session'

const props = defineProps<{ data: Snapshot }>()
const session = useSession()
const message = ref('')
async function update(id: string, action: 'retry' | 'allow-redownload') {
  message.value = ''
  message.value = await session.updateDownload(id, action) ?? ''
}
const dialog = ref<HTMLDialogElement>()
const failure = ref('')
async function clearHistory() {
  failure.value = ''
  try {
    await session.clearDownloads()
    filter.value = 'all'
    message.value = '下载记录已清空'
    dialog.value?.close()
  } catch (e) {
    failure.value = e instanceof Error ? e.message : '清空失败'
  }
}
const filter = ref('all')
const filters = { all: '全部', ok: '已提交', failed: '失败', pending: '提交中' }
const badges = new Map([
  ['ok', ['green', '已提交']], ['failed', ['red', '失败']],
  ['pending', ['blue', '提交中']], ['duplicate', ['gray', '重复跳过']]
])
const failed = computed(() => props.data.downloads.filter(d => d.status === 'failed').length)
const rows = computed(() => props.data.downloads
  .filter(d => filter.value === 'all' || d.status === filter.value)
  .map(d => ({
    ...d, badge: badges.get(d.status) ?? ['gray', d.status || '未知'],
    method: d.mode === 'magnet' ? '磁力链接' : d.mode === 'url' ? 'URL 提交' : '种子文件'
  })))
</script>

<template>
  <header class="page-head">
    <div class="page-heading">
      <span class="page-icon" v-html="icon('nav-downloads',21)"></span>
      <div>
        <h1 class="page-title">下载记录</h1>
        <p class="page-sub">「已提交」表示 qBittorrent 已接收任务。下载进度请在 qBittorrent 查看。</p>
      </div>
    </div>
    <div class="page-actions" v-if="data.downloads.length">
      <button class="btn btn-danger" :disabled="session.busy" @click="dialog?.showModal()">
        <span v-html="icon('trash')"></span>清空记录
      </button>
    </div>
  </header>
  <dialog ref="dialog" class="modal sm" aria-labelledby="clear-title" @close="failure = ''" @cancel="session.busy && $event.preventDefault()">
    <div class="modal-head"><h2 class="modal-title" id="clear-title">清空下载记录</h2></div>
    <div class="modal-body">
      只会清空本应用的历史记录，不会删除 qBittorrent 中的任务；清空后这些条目不再参与去重，可以重新下载。
      <p v-if="failure" class="notice red" role="alert">{{ failure }}</p>
    </div>
    <div class="modal-foot">
      <button class="btn" autofocus :disabled="session.busy" @click="dialog?.close()">取消</button>
      <button class="btn btn-danger" :disabled="session.busy" @click="clearHistory">清空记录</button>
    </div>
  </dialog>
  <div class="toolbar">
    <div class="filters">
      <button v-for="(label,key) in filters" :key="key" class="filter" :class="{active: filter === key}"
        :aria-pressed="filter === key" @click="filter = key">{{ label }}
        <span v-if="key === 'all'" class="faint">{{ data.downloads.length }}</span>
        <span v-if="key === 'failed' && failed" class="faint">{{ failed }}</span>
      </button>
    </div>
    <div class="small faint">今日 {{ data.stats.downloadsToday }} 条 · 累计 {{ data.stats.downloadsTotal }} 条成功</div>
  </div>
  <div v-if="message" class="notice" role="status">{{ message }}</div>
  <div v-if="!data.downloads.length" class="empty">
    <div class="empty-icon" v-html="icon('download',30)"></div>
    <h3>还没有下载记录</h3>
    <p>追番检查到新匹配条目并成功提交后，会在这里留下记录。失败的条目可以手动重试。</p>
    <div class="empty-actions"><RouterLink class="btn btn-primary" to="/subs"><span v-html="icon('rss')"></span>去管理追番</RouterLink></div>
  </div>
  <div v-else-if="!rows.length" class="empty">
    <div class="empty-icon" v-html="icon('search',28)"></div>
    <h3>没有符合筛选的记录</h3>
    <p>换一个状态筛选看看。</p>
    <div class="empty-actions"><button class="btn" @click="filter = 'all'">查看全部</button></div>
  </div>
  <div v-else class="card">
    <div class="card-body" style="padding:4px 0 0">
      <div class="table-wrap download-table">
        <table class="table">
          <thead><tr><th>条目</th><th>追番</th><th>下载目录</th><th>时间</th><th>状态</th><th class="t-actions">操作</th></tr></thead>
          <tbody>
            <tr v-for="x in rows" :key="x.id">
              <td>
                <div class="t-title" :title="x.title"><span v-if="x.episodeLabel" class="chip accent t-ep">{{ x.episodeLabel }}</span> {{ x.title }}</div>
                <div v-if="x.error" class="t-sub" style="color:var(--red);max-width:420px">{{ x.error }}</div>
                <div v-else class="t-sub">{{ x.method }}</div>
              </td>
              <td><span class="small muted">{{ x.subName || '—' }}</span></td>
              <td><div class="cell-path" :title="x.savePath">{{ x.savePath || 'qB 默认' }}</div></td>
              <td class="t-time">{{ fmtDate(x.createdAt) }}</td>
              <td><span class="badge" :class="x.badge[0]">{{ x.badge[1] }}</span></td>
              <td class="t-actions">
                <button v-if="x.status === 'failed'" class="btn btn-sm" :disabled="session.busy" @click="update(x.id, 'retry')">
                  <span v-html="icon('refresh',13)"></span>重试
                </button>
                <button v-if="['ok','duplicate'].includes(x.status) && x.dedupe !== false" class="btn btn-sm btn-ghost"
                  :disabled="session.busy" @click="update(x.id, 'allow-redownload')" title="qB 里删掉任务后，点这里让该条目可以重新下载">
                  <span v-html="icon('refresh',13)"></span>允许重下
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div class="download-cards">
        <div v-for="x in rows" :key="x.id" class="download-card">
          <div class="dc-head">
            <span class="badge" :class="x.badge[0]">{{ x.badge[1] }}</span>
            <span class="dc-time">{{ fmtDate(x.createdAt) }}</span>
          </div>
          <div class="dc-title">{{ x.title }}</div>
          <div class="dc-meta">
            <span><i v-html="icon('rss',11)"></i>{{ x.subName || '—' }}</span>
            <span class="dc-path"><i v-html="icon('folder',11)"></i>{{ x.savePath || 'qB 默认路径' }}</span>
          </div>
          <div v-if="x.error" class="dc-error">{{ x.error }}</div>
          <div class="dc-foot"><span class="faint">{{ x.method }}</span>
            <button v-if="x.status === 'failed'" class="btn btn-sm" :disabled="session.busy" @click="update(x.id, 'retry')">
              <span v-html="icon('refresh',13)"></span>重试
            </button>
            <button v-if="['ok','duplicate'].includes(x.status) && x.dedupe !== false" class="btn btn-sm btn-ghost"
              :disabled="session.busy" @click="update(x.id, 'allow-redownload')" title="qB 里删掉任务后，点这里让该条目可以重新下载">
              <span v-html="icon('refresh',13)"></span>允许重下
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
