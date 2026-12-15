<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { icon } from '../../app/www/ui.mjs'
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
  <dialog ref="dialog" class="modal" aria-labelledby="search-title" @cancel.prevent="emit('close')">
    <div class="modal-head">
      <h2 id="search-title" class="modal-title">搜索番剧</h2>
      <button class="icon-btn modal-close" aria-label="关闭" @click="emit('close')" v-html="icon('x')"></button>
    </div>
    <div class="modal-body">
      <form class="form" @submit.prevent="search">
        <div class="form-grid">
          <label class="field"><span class="field-label">搜索站点</span>
            <select class="select" v-model="baseId">
              <option v-for="site in sites" :key="site.id" :value="site.id">{{ site.name }} — {{ site.url }}</option>
            </select>
          </label>
          <label class="field"><span class="field-label">番剧名</span>
            <input class="input" v-model="query" autofocus required maxlength="60" type="search" placeholder="例如：久留美">
          </label>
        </div>
        <div class="btn-row">
          <button class="btn btn-primary" :disabled="pending || !query.trim() || !baseId">
            <span v-html="icon('search')"></span>{{ pending ? '搜索中…' : '搜索' }}
          </button>
        </div>
      </form>
      <p v-if="error" class="notice red" role="alert">{{ error }}</p>
      <p v-if="result && !result.results.length" class="notice" role="status">未找到相关番剧，请换个关键词。</p>
      <div v-if="result?.results.length" class="search-list">
        <article v-for="show in result.results" :key="show.bangumiId" class="search-hit">
          <img v-if="show.cover" class="search-cover" :src="'./api/image?url=' + encodeURIComponent(show.cover)"
            alt="" loading="lazy" @error="show.cover = ''">
          <div v-else class="search-cover search-cover-empty"></div>
          <div class="search-main">
            <div class="search-title-row"><h3 class="search-title">{{ show.title || '番剧 ' + show.bangumiId }}</h3></div>
            <div class="search-sub small faint">{{ show.homeUrl }}</div>
            <p v-if="!show.subgroups.length">暂无字幕组</p>
            <div class="subgroup-list">
              <button v-for="group in show.subgroups" :key="group.id" class="subgroup-chip" :class="{ hit:group.matched }"
                @click="pick(show.title, show.bangumiId, group.id)">
                <span class="subgroup-head"><strong>{{ group.name }}</strong>
                  <span v-if="group.episodeCount">{{ group.episodeCount }} 集</span>
                  <span v-else-if="group.matched">匹配 {{ group.matched }} 条</span>
                </span>
              </button>
            </div>
          </div>
        </article>
      </div>
    </div>
  </dialog>
</template>
