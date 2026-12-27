<script setup lang="ts">
import { useModalDialog } from './useModalDialog'
import { onUnmounted, ref, watch } from 'vue'
import { fmtBytes, icon } from '../../app/www/ui.mjs'
import { useSession, type SearchResponse, type SearchShow, type SearchSubgroup, type Site, type SubPreset } from './session'

const SEARCH_HISTORY_KEY = import.meta.env.MODE === 'stable' ? 'anirss:search-history' : 'anirss-next.search-history'
const SEARCH_HISTORY_MAX = 8

const props = defineProps<{ sites: Site[] }>()
const emit = defineEmits<{ close: []; pick: [preset: SubPreset] }>()
const session = useSession()
useModalDialog()
const query = ref('')
const baseId = ref(props.sites.find(s => /mikan/i.test(s.url))?.id ?? props.sites[0]?.id ?? '')
const result = ref<SearchResponse>()
const error = ref('')
const enrichWarning = ref('')
const lastTerm = ref('')
const pending = ref(false)
const enriching = ref(false)
const brokenCovers = ref(new Set<string>())
const history = ref<string[]>(readHistory())
let controller: AbortController | undefined
let seq = 0

function readHistory(): string[] {
  try {
    const raw = localStorage.getItem(SEARCH_HISTORY_KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list)
      ? list.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, SEARCH_HISTORY_MAX)
      : []
  } catch {
    return []
  }
}

function rememberSearch(term: string) {
  const q = term.trim()
  if (!q) return
  const rest = readHistory().filter(x => x.toLowerCase() !== q.toLowerCase())
  const next = [q, ...rest].slice(0, SEARCH_HISTORY_MAX)
  history.value = next
  try {
    localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(next))
  } catch { /* 隐私模式忽略 */ }
}

function clearHistory() {
  history.value = []
  try {
    localStorage.removeItem(SEARCH_HISTORY_KEY)
  } catch { /* 隐私模式忽略 */ }
}

function sizeRangeText(min?: number, max?: number) {
  const lo = Number(min) || 0
  const hi = Number(max) || 0
  if (!lo || !hi) return ''
  if (hi <= lo || hi - lo <= Math.max(1024 * 1024, hi * 0.01)) return fmtBytes(hi)
  return `${fmtBytes(lo)}–${fmtBytes(hi)}`
}

function subgroupSizeText(s: SearchSubgroup) {
  const parts: string[] = []
  const single = sizeRangeText(s.sizeMin, s.sizeMax)
  if (single) parts.push(`单集 ${single}`)
  if (s.batchSize) parts.push(`合集 ${fmtBytes(s.batchSize)}`)
  return parts.join(' · ')
}

function subgroupTooltip(s: SearchSubgroup) {
  const singleRange = sizeRangeText(s.sizeMin, s.sizeMax)
  return [
    s.episodeText ? `收录：第 ${s.episodeText} 集` : '',
    s.matched ? `本次搜索匹配 ${s.matched} 条` : '',
    s.countSource === 'rss' ? '集数按字幕组 RSS 统计' : (s.countSource ? '集数按番组主页统计' : ''),
    s.batch ? '含合集' : '',
    singleRange ? `单集 ${singleRange}` : '',
    s.batchSize ? `合集 ${fmtBytes(s.batchSize)}${s.batchLabel && s.batchLabel !== '合集' ? `（${s.batchLabel}）` : ''}` : '',
    s.sampleTitle || s.rssUrl || ''
  ].filter(Boolean).join(' · ')
}

function matchedCount(g: SearchShow) {
  return Number(g.matched || g.hitCount || 0)
}

function pick(title: string, bangumiId: string, subgroupid: string) {
  const source = result.value
  if (!source) return
  emit('pick', {
    name: title,
    baseId: source.baseId,
    path: 'RSS/Bangumi?' + new URLSearchParams({ bangumiId, subgroupid })
  })
}

function cancelActive() {
  controller?.abort()
  controller = undefined
  pending.value = false
  enriching.value = false
}

watch(baseId, () => {
  cancelActive()
  result.value = undefined
  error.value = enrichWarning.value = ''
})
onUnmounted(cancelActive)

function useHistory(term: string) {
  query.value = term
  search()
}

async function search() {
  const term = query.value.trim()
  const site = baseId.value
  if (!term || !site) return
  cancelActive()
  const runSeq = ++seq
  controller = new AbortController()
  const { signal } = controller
  if (lastTerm.value !== term || result.value?.baseId !== site) result.value = undefined
  lastTerm.value = term
  error.value = ''
  enrichWarning.value = ''
  brokenCovers.value = new Set()
  pending.value = true
  enriching.value = false
  rememberSearch(term)

  let core: SearchResponse
  try {
    core = await session.search(term, site, signal, 'core')
  } catch (e) {
    if (signal.aborted || runSeq !== seq) return
    pending.value = false
    error.value = e instanceof Error ? e.message : '搜索失败'
    return
  }
  if (signal.aborted || runSeq !== seq) return
  if (!core.results.length && result.value?.results.length) {
    pending.value = false
    error.value = '本次未找到匹配，仍显示上次的结果。'
    return
  }
  result.value = core
  pending.value = false
  if (!core.pending || !core.results.length) return

  enriching.value = true
  try {
    const full = await session.search(term, site, signal, 'full')
    if (signal.aborted || runSeq !== seq) return
    if (full.results.length) result.value = full
    if (!full.results.length || full.enriched === false) {
      enrichWarning.value = '部分字幕组统计未完成，集数和体积可能不完整。'
    }
  } catch (e) {
    if (signal.aborted || runSeq !== seq) return
    const msg = e instanceof Error ? e.message : '请求超时'
    enrichWarning.value = core.homePending ? `番剧详情未补全，保留已有结果：${msg}` : `体积统计未完成，先显示番组主页大小：${msg}`
  } finally {
    if (!signal.aborted && runSeq === seq) enriching.value = false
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
          <button class="btn btn-primary" :class="{ 'is-busy': pending }" :disabled="pending || !query.trim() || !baseId">
            <span v-html="icon('search')"></span>{{ pending ? '搜索中…' : '搜索' }}
          </button>
        </div>
      </form>
      <div v-if="history.length" class="search-history">
        <button v-for="item in history" :key="item" class="chip chip-btn" type="button" @click="useHistory(item)">{{ item }}</button>
        <button class="icon-btn search-history-clear" type="button" title="清除搜索历史" aria-label="清除搜索历史"
          @click="clearHistory" v-html="icon('trash', 13)"></button>
      </div>
      <template v-if="pending && !result?.results.length">
        <div class="search-progress">
          <div class="search-progress-head">
            <span class="spinner"></span>
            <span class="search-stage">正在搜索站点…</span>
          </div>
        </div>
        <div class="search-list search-skeleton">
          <div v-for="n in 3" :key="n" class="search-hit is-ghost">
            <div class="search-cover search-cover-empty"></div>
            <div class="search-main">
              <span class="sk-line" style="width:38%"></span>
              <span class="sk-line" style="width:62%"></span>
              <div class="sk-chips"><span class="sk-chip"></span><span class="sk-chip"></span><span class="sk-chip"></span></div>
            </div>
          </div>
        </div>
      </template>
      <div v-if="error" class="notice red" role="alert">
        <span v-html="icon('alert')"></span><div>{{ error }}</div>
        <button v-if="query.trim() === lastTerm" type="button" class="btn btn-sm" @click="search">重试搜索</button>
      </div>
      <div v-if="!error && !pending && result && !result.results.length" class="qb-empty" role="status">没有找到匹配的番剧，换个关键词或到站点确认名字。</div>
      <template v-else-if="result?.results.length">
        <div class="search-summary small faint">搜索「{{ result.query }}」：{{ result.results.length }} 部番剧 / {{ result.totalEpisodes }} 条单集 · {{ result.baseName || '' }}</div>
        <div v-if="enriching" class="search-pending small"><span class="spinner"></span> {{ result?.homePending ? '正在加载番剧详情，补全字幕组和统计信息…' : '正在补齐字幕组精确体积…' }}</div>
        <div v-if="!pending && !error && (result.partial || enrichWarning)" class="notice amber" role="status">
          <span v-html="icon('alert')"></span>
          <div>
            <div v-if="result.partial">部分站点页面未加载，番剧或字幕组可能不全。</div>
            <div v-if="enrichWarning">{{ enrichWarning }}</div>
          </div>
          <button v-if="!enriching && query.trim() === lastTerm" type="button" class="btn btn-sm" @click="search">重试搜索</button>
        </div>
        <div class="search-list">
          <article v-for="show in result.results" :key="show.bangumiId" class="search-hit">
            <img v-if="show.cover && !brokenCovers.has(show.bangumiId)" class="search-cover"
              :src="'./api/image?url=' + encodeURIComponent(show.cover)" alt="" loading="lazy"
              @error="brokenCovers.add(show.bangumiId)">
            <div v-else class="search-cover search-cover-empty"></div>
            <div class="search-main">
              <div class="search-title-row">
                <h3 class="search-title">{{ show.title || '番剧 ' + show.bangumiId }}</h3>
                <span v-if="show.airWeekday" class="chip"><span v-html="icon('clock')"></span>{{ show.airWeekday }}</span>
                <span v-if="show.episodeTotal" class="chip">全 {{ show.episodeTotal }} 话</span>
                <span v-else-if="show.episodes" class="chip">全 {{ show.episodes }} 话</span>
                <span v-if="matchedCount(show)" class="chip accent">本次匹配 {{ matchedCount(show) }} 条</span>
                <span v-else-if="show.fromWorks" class="chip muted" title="这条只出现在站点搜索页：RSS 搜索里没有它的近期条目，所以本次匹配为 0 条">仅搜索页收录</span>
              </div>
              <div class="search-sub small faint">{{ show.homeUrl }}</div>
              <p v-if="!show.subgroups.length">{{ enriching && result.homePending ? '正在查询字幕组…' : '暂无字幕组' }}</p>
              <div class="subgroup-list">
                <button v-for="group in show.subgroups" :key="group.id" class="subgroup-chip"
                  :class="{ hit: group.matched, 'has-size': Boolean(subgroupSizeText(group)) }"
                  :title="subgroupTooltip(group)"
                  @click="pick(show.title, show.bangumiId, group.id)">
                  <span class="subgroup-head"><strong>{{ group.name }}</strong>
                    <span>{{ group.episodeCount ? '全 ' + group.episodeCount + ' 集' : group.matched ? '匹配 ' + group.matched + ' 条' : '全部' }}</span>
                  </span>
                  <span v-if="subgroupSizeText(group)" class="subgroup-size">{{ subgroupSizeText(group) }}</span>
                </button>
              </div>
            </div>
          </article>
        </div>
      </template>
    </div>
  </dialog>
</template>
