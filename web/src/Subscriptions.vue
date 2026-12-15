<script setup lang="ts">
import { computed, ref } from 'vue'
import { useSession, type Snapshot, type SubPreset } from './session'

import { icon } from '../../app/www/ui.mjs'
import SubCard from './SubCard.vue'
import SubForm from './SubForm.vue'
import SubPreview from './SubPreview.vue'
import BangumiSearch from './BangumiSearch.vue'
const removing = ref<Snapshot['subs'][number]>()
const confirmDialog = ref<HTMLDialogElement>()
const deletionError = ref('')
function askDelete(sub: Snapshot['subs'][number]) {
  removing.value = sub
  deletionError.value = ''
  confirmDialog.value?.showModal()
}
async function remove() {
  if (!removing.value) return
  try {
    await session.deleteSub(removing.value.id)
    confirmDialog.value?.close()
  } catch (e) {
    deletionError.value = e instanceof Error ? e.message : '删除失败'
  }
}
const searching = ref(false)
const example = ref(false)
const preview = ref<Snapshot['subs'][number]>()
const editor = ref<Snapshot['subs'][number] | null>()
const preset = ref<SubPreset>()
function selectGroup(value: SubPreset) {
  searching.value = false
  preset.value = value
  editor.value = null
}
function closeEditor() {
  example.value = false
  editor.value = undefined
  preset.value = undefined
}
function saved() {
  closeEditor()
  query.value = ''
  status.value = 'all'
}
const session = useSession()
const props = defineProps<{ data: Snapshot }>()
const query = ref('')
const status = ref('all')
const grid = ref(false)
try { grid.value = localStorage.getItem('anirss-next.subview') === 'grid' } catch { /* 默认列表 */ }
function changeView(value: boolean) {
  grid.value = value
  try { localStorage.setItem('anirss-next.subview', value ? 'grid' : 'list') } catch { /* 仅本次有效 */ }
}
const filters = computed(() => {
  const all = props.data.subs
  return [
    { id:'all', label:'全部', items:all },
    { id:'enabled', label:'已启用', items:all.filter(s => s.enabled) },
    { id:'paused', label:'已暂停', items:all.filter(s => !s.enabled) },
    { id:'error', label:'异常', items:all.filter(s => s.lastCheck?.ok === false) }
  ]
})
const results = computed(() => {
  const term = query.value.trim().toLowerCase()
  const list = filters.value.find(f => f.id === status.value)?.items ?? []
  return list.filter(sub => sub.name.toLowerCase().includes(term))
})
</script>

<template>
  <header class="page-head">
    <div class="page-heading">
      <span class="page-icon" v-html="icon('nav-subs',21)"></span>
      <div>
        <h1 class="page-title">追番</h1>
        <p class="page-sub">共 {{ data.subs.length }} 个追番 · {{ data.stats.due }} 个等待检查</p>
      </div>
    </div>
    <div class="page-actions">
      <button class="btn btn-primary" :disabled="session.busy" @click="editor = null"><span v-html="icon('plus')"></span>新增追番</button>
      <button class="btn" :disabled="!data.bases.length" @click="searching = true"><span v-html="icon('search')"></span>搜索番剧</button>
    </div>
  </header>
  <BangumiSearch v-if="searching" :sites="data.bases" @pick="selectGroup" @close="searching = false" />
  <div class="next-content">
    <SubPreview v-if="preview" :sub="preview" @close="preview = undefined" />
  </div>
  <dialog ref="confirmDialog" class="modal sm" aria-labelledby="delete-title" @cancel="session.busy && $event.preventDefault()" @close="removing = undefined">
    <div class="modal-head"><h2 id="delete-title" class="modal-title">删除追番</h2></div>
    <div class="modal-body">
      确定删除「{{ removing?.name }}」吗？已下载记录和 qBittorrent 中的任务不会被删除。
      <p v-if="deletionError" role="alert" class="notice red">{{ deletionError }}</p>
    </div>
    <div class="modal-foot">
      <button class="btn" autofocus :disabled="session.busy" @click="confirmDialog?.close()">取消</button>
      <button class="btn btn-danger" :disabled="session.busy" @click="remove">删除追番</button>
    </div>
  </dialog>
  <SubForm v-if="editor !== undefined" :example="example" :original="editor ?? undefined" :preset="preset" @close="closeEditor" @saved="saved" />
  <div class="toolbar">
    <div class="filters" role="group" aria-label="追番状态">
      <button v-for="f in filters" :key="f.id" class="filter" :class="{active: status === f.id}"
        :aria-pressed="status === f.id" @click="status = f.id">
        {{ f.label }} <span v-if="f.items.length" class="faint">{{ f.items.length }}</span>
      </button>
    </div>
    <div class="toolbar-right">
      <input class="input" v-model="query" type="search" aria-label="搜索追番" placeholder="按名称搜索">
      <div class="view-switch">
        <button class="view-btn" :class="{ active: !grid }" :aria-pressed="!grid" title="列表视图" @click="changeView(false)" v-html="icon('list',15)"></button>
        <button class="view-btn" :class="{ active: grid }" :aria-pressed="grid" title="封面视图" @click="changeView(true)" v-html="icon('grid',15)"></button>
      </div>
    </div>
  </div>
  <div v-if="!data.subs.length" class="empty">
    <div class="empty-icon" v-html="icon('rss',30)"></div>
    <h3>还没有追番</h3>
    <p>选一个内置站点、填写追番路径和正则，就可以开始自动追番。</p>
    <div class="empty-actions">
      <button class="btn btn-primary" @click="editor = null"><span v-html="icon('plus')"></span>新增追番</button>
      <button class="btn" :disabled="!data.bases.length" @click="searching = true"><span v-html="icon('search')"></span>搜索番剧</button>
      <button class="btn" @click="example = true; editor = null"><span v-html="icon('zap')"></span>填入 Mikan 示例</button>
      <RouterLink class="btn btn-ghost" to="/library"><span v-html="icon('server')"></span>查看内置站点</RouterLink>
    </div>
  </div>
  <div v-else-if="!results.length" class="empty">
    <div class="empty-icon" v-html="icon('search',28)"></div>
    <h3>没有符合筛选的追番</h3>
    <div class="empty-actions"><button class="btn" @click="query = ''; status = 'all'">查看全部</button></div>
  </div>
  <div v-else :class="grid ? 'sub-grid' : 'sub-list'">
    <SubCard v-for="sub in results" :key="sub.id" :grid="grid" :sub="sub" @remove="askDelete(sub)" @edit="editor = sub" @preview="preview = sub" />
  </div>
</template>

<style scoped>
.toolbar-right input { width:min(180px, 100%); min-width:0 }
</style>
