<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useSession, type Site, type SubPreset } from './session'

const props = defineProps<{ sites: Site[] }>()
const emit = defineEmits<{ close: []; pick: [preset: SubPreset] }>()
const session = useSession()
const dialog = ref<HTMLDialogElement>()
const query = ref('')
const baseId = ref(props.sites.find(s => /mikan/i.test(s.url))?.id ?? props.sites[0]?.id ?? '')
const result = ref<Awaited<ReturnType<typeof session.search>>>()
const error = ref('')
const pending = ref(false)
let controller: AbortController | undefined

function pick(title: string, bangumiId: string, subgroupid: string) {
  const source = result.value
  if (!source) return
  emit('pick', {
    name: title,
    baseId: source.baseId,
    path: 'RSS/Bangumi?' + new URLSearchParams({ bangumiId, subgroupid })
  })
}

function reset() {
  controller?.abort()
  pending.value = false
  result.value = undefined
  error.value = ''
}
watch([query, baseId], reset)
onMounted(() => dialog.value?.showModal())
onUnmounted(reset)

async function search() {
  reset()
  if (!query.value.trim() || !baseId.value) return
  controller = new AbortController()
  const { signal } = controller
  pending.value = true
  try {
    const response = await session.search(query.value.trim(), baseId.value, signal)
    if (!signal.aborted) result.value = response
  } catch (e) {
    if (!signal.aborted) error.value = e instanceof Error ? e.message : '搜索失败'
  } finally {
    if (!signal.aborted) pending.value = false
  }
}
</script>

<template>
  <dialog ref="dialog" aria-labelledby="search-title" @cancel.prevent="emit('close')">
    <section>
      <button class="secondary close" @click="emit('close')">关闭</button>
      <h2 id="search-title">搜索番剧</h2>
      <form @submit.prevent="search">
        <label>搜索站点
          <select v-model="baseId">
            <option v-for="site in sites" :key="site.id" :value="site.id">{{ site.name }}</option>
          </select>
        </label>
        <label>番剧名<input v-model="query" autofocus required maxlength="60" type="search"></label>
        <button :disabled="pending || !query.trim() || !baseId">{{ pending ? '搜索中…' : '搜索' }}</button>
      </form>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="result && !result.results.length" role="status">未找到相关番剧，请换个关键词。</p>
      <article v-for="show in result?.results" :key="show.bangumiId">
        <h3>{{ show.title || '番剧 ' + show.bangumiId }}</h3>
        <p v-if="!show.subgroups.length">暂无字幕组</p>
        <button v-for="group in show.subgroups" :key="group.id" class="secondary"
          @click="pick(show.title, show.bangumiId, group.id)">
          {{ group.name }}
          <small v-if="group.episodeCount"> · {{ group.episodeCount }} 集</small>
          <small v-else-if="group.matched"> · 匹配 {{ group.matched }} 条</small>
        </button>
      </article>
    </section>
  </dialog>
</template>

<style scoped>
dialog { width:min(640px,92vw) }
section { margin:0; overflow-wrap:anywhere }
.close { float:right }
form { border:0; margin:0; padding:0; max-width:none }
select { display:block; width:100%; padding:9px; margin:6px 0 12px; border-radius:9px; font:inherit }
article button { margin:0 8px 8px 0 }
article { border-top:1px solid #82939f66; margin-top:18px }
</style>
