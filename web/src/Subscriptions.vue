<script setup lang="ts">
import { computed, ref } from 'vue'
import { useSession, type Snapshot, type SubPreset } from './session'

import SubForm from './SubForm.vue'
import SubPreview from './SubPreview.vue'
import BangumiSearch from './BangumiSearch.vue'
const searching = ref(false)
const preview = ref<Snapshot['subs'][number]>()
const editor = ref<Snapshot['subs'][number] | null>()
const preset = ref<SubPreset>()
function selectGroup(value: SubPreset) {
  searching.value = false
  preset.value = value
  editor.value = null
}
function closeEditor() {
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
const results = computed(() => {
  const term = query.value.trim().toLowerCase()
  return props.data.subs.filter(sub =>
    sub.name.toLowerCase().includes(term) &&
    (status.value === 'all' || (status.value === 'enabled') === sub.enabled)
  )
})
</script>

<template>
  <div class="row">
    <h1>追番</h1>
    <button class="secondary" :disabled="!data.bases.length" @click="searching = true">搜索番剧</button>
    <button :disabled="session.busy" @click="editor = null">新增追番</button>
  </div>
  <BangumiSearch v-if="searching" :sites="data.bases" @pick="selectGroup" @close="searching = false" />
  <SubPreview v-if="preview" :sub="preview" @close="preview = undefined" />
  <SubForm v-if="editor !== undefined" :original="editor ?? undefined" :preset="preset" @close="closeEditor" @saved="saved" />
  <section>
    <div class="filters">
      <input v-model="query" type="search" aria-label="搜索追番" placeholder="按名称搜索">
      <select v-model="status" aria-label="追番状态">
        <option value="all">全部状态</option>
        <option value="enabled">已启用</option>
        <option value="paused">已暂停</option>
      </select>
    </div>
    <p aria-live="polite">显示 {{ results.length }} / {{ data.subs.length }} 个追番</p>
    <p v-if="!data.subs.length">暂无追番</p>
    <p v-else-if="!results.length">没有匹配的追番，请调整搜索条件。</p>
    <article v-for="sub in results" :key="sub.id" class="row">
      <div>
        <h2>{{ sub.name }}</h2>
        <span>{{ sub.enabled ? '已启用' : '已暂停' }} · 累计下载 {{ sub.totalDownloads }} 条</span>
        <p v-if="sub.lastCheck?.ok === false">上次检查失败 · {{ sub.lastCheck.error }}</p>
        <p v-if="sub.enabled">下次检查 · {{ sub.nextCheckAt ? new Date(sub.nextCheckAt).toLocaleString() : '等待检查' }}</p>
      </div>
      <button class="secondary" @click="preview = sub">预览</button>
      <button class="secondary" :disabled="session.busy" @click="editor = sub">编辑</button>
      <button :class="{ secondary: sub.enabled }" :disabled="session.busy"
        @click="session.setEnabled(sub.id, !sub.enabled)">
        {{ sub.enabled ? '暂停' : '启用' }}
      </button>
    </article>
  </section>
</template>

<style scoped>
.filters { display:flex; gap:12px }
input { min-width:0; margin:0 }
select { font:inherit; color:inherit; background:inherit; border:1px solid #82939f; border-radius:9px; padding:6px }
option { background:Canvas; color:CanvasText }
h2, article p { margin:4px 0 }
</style>
